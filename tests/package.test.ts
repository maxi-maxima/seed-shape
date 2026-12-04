import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, test } from "vitest";

const execFileAsync = promisify(execFile);

describe("package build contract", () => {
  test("build output matches the published CLI bin path", async () => {
    const root = process.cwd();
    const packageJson = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as {
      bin: Record<string, string>;
    };
    const tsconfig = JSON.parse(await readFile(join(root, "tsconfig.json"), "utf8")) as {
      compilerOptions: { rootDir?: string; outDir?: string };
      include?: string[];
    };

    expect(packageJson.bin["seed-shape"]).toBe("./dist/cli.js");
    expect(tsconfig.compilerOptions.outDir).toBe("dist");
    expect(tsconfig.compilerOptions.rootDir).toBe("src");
    expect(tsconfig.include).toEqual(["src/**/*.ts"]);
  });

  test("ships a runnable CLI and example schema", async () => {
    const root = process.cwd();
    const out = await mkdtemp(join(tmpdir(), "seed-shape-package-"));

    try {
      const packageJson = JSON.parse(await readFile(join(root, "package.json"), "utf8")) as { version: string };
      const cli = join(root, "dist", "cli.js");
      const version = await execFileAsync(process.execPath, [cli, "--version"], { cwd: root });
      expect(version.stdout.trim()).toBe(packageJson.version);

      const demo = await execFileAsync(process.execPath, [cli, "demo", "--out", out], { cwd: root });
      expect(demo.stdout).toContain("Wrote 5 files");
      await expect(readFile(join(out, "seed-shape.report.json"), "utf8")).resolves.toContain('"files"');

      expect(process.env.npm_execpath).toBeTruthy();
      const packed = await execFileAsync(
        process.execPath,
        [process.env.npm_execpath!, "pack", "--dry-run", "--ignore-scripts", "--json"],
        { cwd: root }
      );
      const manifests = JSON.parse(packed.stdout) as Array<{ files: Array<{ path: string }> }>;
      const files = manifests[0]?.files.map((file) => file.path) ?? [];
      expect(files).toContain("dist/cli.js");
      expect(files).toContain("examples/shop.schema.json");
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });
});
