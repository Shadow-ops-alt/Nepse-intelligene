package com.nepse.terminal.mobile;

/** Plain-JDK test for the pack update decision; no Android device needed. */
public final class PackUpdatePolicyTest {
    private static int failures;

    private static void check(String name, boolean actual, boolean expected) {
        if (actual != expected) {
            failures += 1;
            System.out.println("FAIL " + name + ": expected " + expected + ", got " + actual);
        } else {
            System.out.println("ok   " + name);
        }
    }

    private static boolean newer(
            String remoteVersion,
            String remoteSession,
            String remoteGenerated,
            String installedVersion,
            String installedSession,
            String installedGenerated) {
        return PackUpdatePolicy.isNewer(
                remoteVersion,
                remoteSession,
                remoteGenerated,
                installedVersion,
                installedSession,
                installedGenerated);
    }

    public static void main(String[] args) {
        check("fresh install", newer(
                "0.9.2", "2026-11-27", "2026-12-05T01:00:00.000Z",
                "", "", ""), true);
        check("identical pack", newer(
                "0.9.2", "2026-11-27", "2026-12-05T01:00:00.000Z",
                "0.9.2", "2026-11-27", "2026-12-05T01:00:00.000Z"), false);

        // A newer session wins even if the version label is lower.
        check("newer session", newer(
                "0.9.1", "2026-12-01", "2026-12-06T01:00:00.000Z",
                "0.9.2", "2026-11-27", "2026-12-05T01:00:00.000Z"), true);
        check("older session", newer(
                "0.9.9", "2026-11-20", "2026-12-04T01:00:00.000Z",
                "0.9.2", "2026-11-27", "2026-12-05T01:00:00.000Z"), false);

        check("newer generated", newer(
                "0.9.2", "2026-11-27", "2026-12-05T09:00:00.000Z",
                "0.9.2", "2026-11-27", "2026-12-05T01:00:00.000Z"), true);
        check("older generated", newer(
                "0.9.2", "2026-11-27", "2026-12-04T09:00:00.000Z",
                "0.9.2", "2026-11-27", "2026-12-05T01:00:00.000Z"), false);

        check("newer version", newer(
                "0.9.3", "2026-11-27", "2026-12-05T01:00:00.000Z",
                "0.9.2", "2026-11-27", "2026-12-05T01:00:00.000Z"), true);
        // The regression: an older release pack must never replace a newer one.
        check("older version", newer(
                "0.9.0", "2026-11-27", "2026-12-05T01:00:00.000Z",
                "0.9.2", "2026-11-27", "2026-12-05T01:00:00.000Z"), false);

        check("0.9.2 > 0.9.1",
                PackUpdatePolicy.compareVersions("0.9.2", "0.9.1") > 0, true);
        check("0.10.0 > 0.9.9",
                PackUpdatePolicy.compareVersions("0.10.0", "0.9.9") > 0, true);
        check("2.0 > 1.99",
                PackUpdatePolicy.compareVersions("2.0", "1.99") > 0, true);
        check("1.0 == 1.0.0",
                PackUpdatePolicy.compareVersions("1.0", "1.0.0") == 0, true);

        if (failures > 0) {
            System.out.println(failures + " failure(s)");
            System.exit(1);
        }
        System.out.println("all pack update policy checks passed");
    }
}
