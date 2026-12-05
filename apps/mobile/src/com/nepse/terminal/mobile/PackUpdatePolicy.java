package com.nepse.terminal.mobile;

/**
 * Pure decision logic for replacing the installed data pack.
 *
 * Kept free of Android imports so it can be compiled and tested with a plain
 * JDK: {@code apps/mobile/test/PackUpdatePolicyTest.java}.
 */
final class PackUpdatePolicy {
    private PackUpdatePolicy() {
    }

    /**
     * A pack is newer when the data session, its generated timestamp or the
     * pack version moves forward. Equal or older metadata is never installed:
     * a newer APK may bundle a pack that is ahead of the release manifest.
     */
    static boolean isNewer(
            String remoteVersion,
            String remoteSession,
            String remoteGeneratedAt,
            String installedVersion,
            String installedSession,
            String installedGeneratedAt) {
        String version = value(remoteVersion);
        String session = value(remoteSession);
        String generated = value(remoteGeneratedAt);
        String haveVersion = value(installedVersion);
        String haveSession = value(installedSession);
        String haveGenerated = value(installedGeneratedAt);

        if (!session.isEmpty() && !session.equals(haveSession)) {
            return haveSession.isEmpty() || session.compareTo(haveSession) > 0;
        }
        if (!generated.isEmpty() && !generated.equals(haveGenerated)) {
            return haveGenerated.isEmpty()
                    || generated.compareTo(haveGenerated) > 0;
        }
        if (!version.isEmpty() && !version.equals(haveVersion)) {
            return haveVersion.isEmpty()
                    || compareVersions(version, haveVersion) > 0;
        }
        return false;
    }

    /** Numeric dotted-version comparison; non-numeric parts are ignored. */
    static int compareVersions(String left, String right) {
        String[] a = value(left).split("[^0-9]+");
        String[] b = value(right).split("[^0-9]+");
        int length = Math.max(a.length, b.length);
        for (int index = 0; index < length; index += 1) {
            long x = index < a.length ? parsePart(a[index]) : 0L;
            long y = index < b.length ? parsePart(b[index]) : 0L;
            if (x != y) return x > y ? 1 : -1;
        }
        return 0;
    }

    private static long parsePart(String value) {
        if (value == null || value.isEmpty()) return 0L;
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException error) {
            return 0L;
        }
    }

    private static String value(String text) {
        return text == null ? "" : text.trim();
    }
}
