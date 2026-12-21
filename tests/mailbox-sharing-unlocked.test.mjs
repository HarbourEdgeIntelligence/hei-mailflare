import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

// HEI fork: shared mailboxes follow the unlocked Team plan, not the stored license row.
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-mailbox-sharing-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

const mocks = {
	"drizzle-orm": "export const eq=(c,v)=>({eq:[c,v]});",
	"@/db/schema": "export const licenseSettings={id:'license_settings.id'};",
};

await build({
	stdin: { contents: "export { isTeamMailboxSharingEnabled } from './src/lib/mailboxes/access-utils';", resolveDir: root, loader: "ts" },
	outfile: join(outDir, "access-utils.mjs"),
	bundle: true,
	platform: "node",
	format: "esm",
	packages: "external",
	alias: { "@": join(root, "src") },
	plugins: [{
		name: "mock-sharing-deps",
		setup(builder) {
			builder.onResolve({ filter: /^(drizzle-orm|@\/db\/schema)$/ }, (args) => ({ path: args.path, namespace: "mock" }));
			builder.onLoad({ filter: /.*/, namespace: "mock" }, (args) => ({ contents: mocks[args.path], loader: "js" }));
		},
	}],
	logLevel: "silent",
});
const { isTeamMailboxSharingEnabled } = await import(pathToFileURL(join(outDir, "access-utils.mjs")).href);

const dbWith = (rows) => {
	const query = { from: () => query, where: () => query, limit: async () => rows };
	return { select: () => query };
};

const unactivated = {
	id: "default",
	plan: "community",
	state: "inactive",
	features: "[]",
	seatLimit: 1,
	instanceId: "inst",
	instanceUrl: null,
	activatedAt: null,
	validatedAt: null,
};

test("an installation without a license key can share mailboxes", async () => {
	assert.equal(await isTeamMailboxSharingEnabled(dbWith([unactivated])), true);
});

test("an expired Pro key can still share mailboxes", async () => {
	assert.equal(await isTeamMailboxSharingEnabled(dbWith([{ ...unactivated, plan: "pro", state: "expired" }])), true);
});

test("a missing license row or a failed read leaves sharing off", async () => {
	assert.equal(await isTeamMailboxSharingEnabled(dbWith([])), false);
	assert.equal(await isTeamMailboxSharingEnabled({ select() { throw new Error("no table"); } }), false);
});
