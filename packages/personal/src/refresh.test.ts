import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PersonalStore } from "@stock/store";
import { backupBeforeRefresh } from "./refresh";

const directories: string[] = [];

afterEach(() => {
  while (directories.length > 0) {
    rmSync(directories.pop()!, { recursive: true, force: true });
  }
});

describe("pre-refresh backup", () => {
  it("writes a consistent SQLite backup and keeps the newest five", () => {
    const directory = mkdtempSync(join(tmpdir(), "stock-refresh-backup-"));
    directories.push(directory);
    const store = new PersonalStore(":memory:");
    try {
      for (let index = 0; index < 6; index += 1) {
        const now = new Date(Date.UTC(2026, 0, 1 + index));
        const path = backupBeforeRefresh(store, directory, now);
        expect(existsSync(path)).toBe(true);
      }
      const files = readdirSync(join(directory, "backups")).filter((name) =>
        name.startsWith("pre-refresh-"),
      );
      expect(files).toHaveLength(5);
    } finally {
      store.close();
    }
  });
});
