package com.nepse.terminal.mobile;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.Iterator;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Downloads a mobile data pack zip, verifies every file against the hashes in
 * its manifest, and installs it in filesDir/pack.
 *
 * The archive must contain manifest.json at its root; every path in
 * manifest.files is checked with SHA-256 before the pack is activated. A bad
 * or partial download never replaces the current pack. Downloads retry once on
 * a transient network/server failure, and every stage reports structured
 * progress so the app can show a real progress bar instead of a spinner.
 */
public final class PackUpdater {

    private static final long MAX_ZIP_BYTES = 512L * 1024 * 1024;
    private static final long MAX_UNCOMPRESSED_BYTES = 2L * 1024 * 1024 * 1024;
    private static final long MAX_MANIFEST_BYTES = 1024L * 1024;
    private static final int MAX_ENTRIES = 20_000;
    private static final int DOWNLOAD_ATTEMPTS = 2;

    private PackUpdater() {
    }

    /** Stages shown by the update dialog. */
    public enum Stage {
        DOWNLOADING,
        EXTRACTING,
        VERIFYING,
        INSTALLING,
        DONE
    }

    public interface Progress {
        void update(String message);

        /**
         * Structured progress. {@code total <= 0} means indeterminate;
         * otherwise {@code received} is bytes (download) or files (verify).
         */
        default void stage(Stage stage, String message, long received, long total) {
            update(message);
        }
    }

    /** Result of reading an optional pack manifest. */
    public static final class UpdateInfo {
        public final String url;
        public final String version;
        /** Data build id such as 0.7.0+2026-11-27. */
        public final String build;
        public final String latestSession;
        public final String generatedAt;

        UpdateInfo(String url, String version, String build,
                   String latestSession, String generatedAt) {
            this.url = url;
            this.version = version;
            this.build = build;
            this.latestSession = latestSession;
            this.generatedAt = generatedAt;
        }
    }

    /**
     * Reads a pack manifest such as {@code hosted-config.json}'s
     * {@code packManifestUrl} and returns the latest pack zip.
     *
     * Accepted shape (extra fields ignored):
     *
     * <pre>
     * { "version": "0.6.0", "url": "https://host/latest-mobile-pack.zip" }
     * </pre>
     *
     * It also accepts a nested {@code "pack"} object, GitHub-release style
     * {@code "assets": [{"browser_download_url": ...}]}, and the keys
     * {@code downloadUrl}, {@code zipUrl}, {@code zip}, {@code archive} and
     * {@code asset}. Relative URLs resolve against the manifest URL. The zip
     * is downloaded and verified by {@link #downloadAndInstall} exactly as
     * before; this method only locates it.
     */
    public static UpdateInfo resolveManifest(String manifestUrl) throws IOException {
        if (!isHttpUrl(manifestUrl)) {
            throw new IOException("Enter an http:// or https:// manifest URL");
        }
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(manifestUrl).openConnection();
            connection.setInstanceFollowRedirects(true);
            connection.setUseCaches(false);
            connection.setConnectTimeout(15_000);
            connection.setReadTimeout(30_000);
            connection.setRequestProperty("User-Agent", "NEPSE-Terminal-Android");
            connection.setRequestProperty("Accept", "application/json, text/plain, */*");
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                throw new IOException(httpError("The pack manifest", status));
            }
            byte[] raw;
            ByteArrayOutputStream buffer = new ByteArrayOutputStream(8 * 1024);
            try (InputStream input = new BufferedInputStream(connection.getInputStream())) {
                byte[] chunk = new byte[16 * 1024];
                int read;
                while ((read = input.read(chunk)) != -1) {
                    buffer.write(chunk, 0, read);
                    if (buffer.size() > MAX_MANIFEST_BYTES) {
                        throw new IOException("The pack manifest is larger than 1 MB");
                    }
                }
            }
            raw = buffer.toByteArray();
            if (raw.length == 0) {
                throw new IOException("The pack manifest was empty");
            }
            JSONObject manifest;
            try {
                manifest = new JSONObject(new String(raw, StandardCharsets.UTF_8));
            } catch (Exception error) {
                throw new IOException("The pack manifest is not valid JSON");
            }

            JSONObject source = manifest.optJSONObject("pack");
            if (source == null) source = manifest;
            String version = textOf(source, "version");
            if (version.isEmpty()) version = textOf(manifest, "version");
            String build = textOf(source, "build");
            if (build.isEmpty()) build = textOf(manifest, "build");
            String latestSession = textOf(source, "latestSession");
            if (latestSession.isEmpty()) latestSession = textOf(manifest, "latestSession");
            String generatedAt = textOf(source, "generatedAt");
            if (generatedAt.isEmpty()) generatedAt = textOf(manifest, "generatedAt");

            String candidate = firstText(source,
                    "downloadUrl", "zipUrl", "url", "zip", "archive", "asset",
                    "browser_download_url");
            if (candidate.isEmpty()) {
                JSONArray assets = source.optJSONArray("assets");
                if (assets != null) {
                    for (int index = 0; index < assets.length() && candidate.isEmpty(); index += 1) {
                        Object item = assets.opt(index);
                        if (item instanceof JSONObject) {
                            candidate = firstText((JSONObject) item,
                                    "downloadUrl", "zipUrl", "url",
                                    "browser_download_url");
                        } else if (item instanceof String) {
                            candidate = ((String) item).trim();
                        }
                    }
                }
            }
            if (candidate.isEmpty()) {
                throw new IOException("The pack manifest has no download URL");
            }
            String resolved = resolve(manifestUrl, candidate);
            if (!isHttpUrl(resolved)) {
                throw new IOException("The pack manifest URL is not http(s)");
            }
            return new UpdateInfo(resolved, version, build, latestSession, generatedAt);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String firstText(JSONObject object, String... keys) {
        for (String key : keys) {
            String value = textOf(object, key);
            if (!value.isEmpty()) return value;
        }
        return "";
    }

    private static String textOf(JSONObject object, String key) {
        if (object == null || !object.has(key) || object.isNull(key)) return "";
        Object value = object.opt(key);
        if (value == null || value == JSONObject.NULL) return "";
        return String.valueOf(value).trim();
    }

    private static String resolve(String base, String reference) {
        try {
            return new URL(new URL(base), reference).toString();
        } catch (Exception error) {
            return reference;
        }
    }

    private static boolean isHttpUrl(String value) {
        if (value == null) return false;
        String lower = value.trim().toLowerCase(Locale.US);
        return lower.startsWith("http://") || lower.startsWith("https://");
    }

    private static String httpError(String what, int status) {
        if (status == 429) {
            return what + " is being rate limited (HTTP 429). Try again later.";
        }
        if (status >= 500) {
            return what + " returned a server error (HTTP " + status
                    + "). The update server may be busy; try again later.";
        }
        if (status == 404) {
            return what + " was not found (HTTP 404). The release may not be published yet.";
        }
        return what + " returned HTTP " + status + ".";
    }

    public static File downloadAndInstall(Context context, String url, Progress progress)
            throws IOException {
        if (url == null || !url.startsWith("https://") && !url.startsWith("http://")) {
            throw new IOException("Enter an http:// or https:// URL");
        }
        File cache = new File(context.getCacheDir(), "pack-update.zip");
        File next = new File(context.getFilesDir(), "pack-next");
        deleteTree(next);
        deleteTree(cache);
        try {
            progress.stage(Stage.DOWNLOADING, "Downloading data pack", 0, -1);
            download(url, cache, progress);

            progress.stage(Stage.EXTRACTING, "Unpacking data pack", 0, -1);
            extract(cache, next, progress);

            progress.stage(Stage.VERIFYING, "Verifying data pack", 0, -1);
            JSONObject manifest = verify(next, progress);

            progress.stage(Stage.INSTALLING, "Installing data pack", 0, -1);
            File target = new File(context.getFilesDir(), "pack");
            File backup = new File(context.getFilesDir(), "pack-old");
            deleteTree(backup);
            if (target.exists() && !target.renameTo(backup)) {
                throw new IOException("Could not replace the current data pack");
            }
            if (!next.renameTo(target)) {
                // Put the previous pack back before failing.
                if (backup.exists()) backup.renameTo(target);
                throw new IOException("Could not install the new data pack");
            }
            deleteTree(backup);
            String version = manifest.optString("version", "");
            progress.stage(Stage.DONE, "Data pack "
                    + (version.isEmpty() ? "" : version + " ") + "installed", 0, 0);
            return target;
        } catch (IOException error) {
            deleteTree(next);
            throw error;
        } finally {
            deleteTree(cache);
        }
    }

    private static void download(String url, File target, Progress progress)
            throws IOException {
        IOException last = null;
        for (int attempt = 1; attempt <= DOWNLOAD_ATTEMPTS; attempt += 1) {
            try {
                downloadOnce(url, target, progress);
                return;
            } catch (IOException error) {
                last = error;
                deleteTree(target);
                if (attempt >= DOWNLOAD_ATTEMPTS || !isRetryable(error)) break;
                progress.update("Download interrupted (" + error.getMessage()
                        + "). Retrying…");
                sleep(1_500);
            }
        }
        throw last != null ? last : new IOException("The download failed");
    }

    private static void downloadOnce(String url, File target, Progress progress)
            throws IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setInstanceFollowRedirects(true);
            connection.setUseCaches(false);
            connection.setConnectTimeout(30_000);
            connection.setReadTimeout(120_000);
            connection.setRequestProperty("User-Agent", "NEPSE-Terminal-Android");
            connection.setRequestProperty("Accept", "application/zip,application/octet-stream,*/*");
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("Cache-Control", "no-cache");
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                throw new IOException(httpError("The data pack download", status));
            }
            long declared = connection.getContentLengthLong();
            if (declared > MAX_ZIP_BYTES) {
                throw new IOException("Data pack zip is larger than 512 MB");
            }
            long total = 0;
            long lastReport = 0;
            try (InputStream input = new BufferedInputStream(connection.getInputStream());
                 OutputStreamHolder holder = new OutputStreamHolder(target)) {
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    total += read;
                    if (total > MAX_ZIP_BYTES) {
                        throw new IOException("Data pack zip is larger than 512 MB");
                    }
                    holder.write(buffer, 0, read);
                    long now = System.currentTimeMillis();
                    if (now - lastReport >= 500) {
                        lastReport = now;
                        progress.stage(Stage.DOWNLOADING,
                                describeDownload(total, declared), total, declared);
                    }
                }
            }
            if (total == 0) {
                throw new IOException("The download was empty");
            }
            if (declared > 0 && total != declared) {
                throw new IOException("The download was truncated (" + total
                        + " of " + declared + " bytes)");
            }
            progress.stage(Stage.DOWNLOADING,
                    describeDownload(total, declared), total, declared);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String describeDownload(long received, long total) {
        double mb = received / 1024d / 1024d;
        if (total > 0) {
            double all = total / 1024d / 1024d;
            return String.format(Locale.US,
                    "Downloading data pack: %.1f of %.1f MB", mb, all);
        }
        return String.format(Locale.US, "Downloading data pack: %.1f MB", mb);
    }

    private static boolean isRetryable(IOException error) {
        String message = error.getMessage() == null
                ? "" : error.getMessage().toLowerCase(Locale.US);
        if (message.contains("http 4")) {
            return message.contains("http 408") || message.contains("http 429");
        }
        return message.contains("timeout")
                || message.contains("timed out")
                || message.contains("truncated")
                || message.contains("connection")
                || message.contains("reset")
                || message.contains("http 5")
                || message.contains("unexpected end")
                || message.contains("eof");
    }

    private static void sleep(long millis) throws IOException {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IOException("The update was interrupted");
        }
    }

    private static void extract(File zip, File target, Progress progress)
            throws IOException {
        if (!target.mkdirs() && !target.isDirectory()) {
            throw new IOException("Could not create the pack directory");
        }
        long total = 0;
        int entries = 0;
        try (ZipInputStream input = new ZipInputStream(
                new BufferedInputStream(new FileInputStream(zip)))) {
            ZipEntry entry;
            while ((entry = input.getNextEntry()) != null) {
                entries += 1;
                if (entries > MAX_ENTRIES) {
                    throw new IOException("The archive has too many entries");
                }
                String name = entry.getName().replace('\\', '/');
                if (name.isEmpty()) continue;
                if (name.startsWith("/") || name.contains("..")
                        || name.matches("^[A-Za-z]:.*")) {
                    throw new IOException("The archive contains an unsafe path");
                }
                File file = new File(target, name);
                if (entry.isDirectory()) {
                    if (!file.mkdirs() && !file.isDirectory()) {
                        throw new IOException("Could not create " + name);
                    }
                    continue;
                }
                File parent = file.getParentFile();
                if (parent != null && !parent.mkdirs() && !parent.isDirectory()) {
                    throw new IOException("Could not create " + parent.getName());
                }
                try (FileOutputStream output = new FileOutputStream(file)) {
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        total += read;
                        if (total > MAX_UNCOMPRESSED_BYTES) {
                            throw new IOException("The data pack is larger than 2 GB");
                        }
                        output.write(buffer, 0, read);
                    }
                }
                if (entries % 200 == 0) {
                    progress.stage(Stage.EXTRACTING,
                            "Unpacking data pack (" + entries + " files)",
                            0, -1);
                }
            }
        }
        if (entries == 0) {
            throw new IOException("The archive is empty");
        }
        progress.stage(Stage.EXTRACTING,
                "Unpacked " + entries + " files", entries, entries);
    }

    private static JSONObject verify(File root, Progress progress) throws IOException {
        File manifestFile = new File(root, "manifest.json");
        if (!manifestFile.isFile()) {
            throw new IOException("The archive has no manifest.json");
        }
        JSONObject manifest;
        try {
            manifest = new JSONObject(new String(
                    Files.readAllBytes(manifestFile.toPath()), StandardCharsets.UTF_8));
        } catch (Exception error) {
            throw new IOException("manifest.json is not valid JSON");
        }
        JSONObject files = manifest.optJSONObject("files");
        if (files == null || files.length() == 0) {
            throw new IOException("manifest.json lists no files");
        }
        for (String required : new String[]{"api/meta.json", "api/quotes.json",
                "api/companies.json", "candles/index.json"}) {
            if (!files.has(required)) {
                throw new IOException("manifest.json is missing " + required);
            }
        }
        int total = files.length();
        int checked = 0;
        Iterator<String> keys = files.keys();
        while (keys.hasNext()) {
            String path = keys.next();
            if (path.contains("..") || path.startsWith("/")) {
                throw new IOException("manifest.json has an unsafe path");
            }
            JSONObject entry = files.optJSONObject(path);
            if (entry == null) continue;
            String expected = entry.optString("sha256", "").toLowerCase(Locale.US);
            if (expected.length() != 64) {
                throw new IOException("manifest.json has no hash for " + path);
            }
            File file = new File(root, path);
            if (!file.isFile()) {
                throw new IOException("The archive is missing " + path);
            }
            String actual = sha256(file);
            if (!actual.equals(expected)) {
                throw new IOException("Hash mismatch for " + path
                        + ". Nothing was installed; the current pack is unchanged.");
            }
            checked += 1;
            if (checked % 100 == 0 || checked == total) {
                progress.stage(Stage.VERIFYING,
                        "Verifying data pack (" + checked + "/" + total + " files)",
                        checked, total);
            }
        }
        progress.stage(Stage.VERIFYING,
                "Verified " + checked + " files", checked, Math.max(checked, total));
        if (checked < 4) {
            throw new IOException("The manifest verified too few files");
        }
        return manifest;
    }

    private static String sha256(File file) throws IOException {
        try (InputStream input = new BufferedInputStream(new FileInputStream(file))) {
            MessageDigest digest;
            try {
                digest = MessageDigest.getInstance("SHA-256");
            } catch (Exception error) {
                throw new IOException("SHA-256 is unavailable");
            }
            byte[] buffer = new byte[64 * 1024];
            int read;
            while ((read = input.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
            StringBuilder hex = new StringBuilder(64);
            for (byte value : digest.digest()) {
                hex.append(String.format(Locale.US, "%02x", value & 0xff));
            }
            return hex.toString();
        }
    }

    static void deleteTree(File file) {
        if (file == null || !file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) deleteTree(child);
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
    }

    private static final class OutputStreamHolder implements AutoCloseable {
        private final BufferedOutputStream stream;

        OutputStreamHolder(File file) throws IOException {
            this.stream = new BufferedOutputStream(new FileOutputStream(file));
        }

        void write(byte[] bytes, int offset, int length) throws IOException {
            stream.write(bytes, offset, length);
        }

        @Override
        public void close() throws IOException {
            stream.close();
        }
    }
}
