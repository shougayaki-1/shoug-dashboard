import assert from "node:assert/strict";
import { test } from "node:test";
import { pending, snapshot, statusOf } from "../src/domain.ts";
import { fixture, type Scenario, scenarios } from "../src/fixtures.ts";

for (const key of Object.keys(scenarios) as Scenario[])
	test(key, () => {
		const s = fixture(key);
		assert.deepEqual(s, fixture(key));
		assert.deepEqual(
			[s.life, s.dev, s.media, s.infra].map((r) => Object.keys(r).length),
			[6, 6, 4, 5],
		);
		assert.equal(
			pending(s)?.length,
			["overflow", "approval"].includes(key) ? 1 : 0,
		);
	});
test("reject malformed snapshots", () => {
	const s = fixture("normal");
	for (const patch of [
		{ demo: false },
		{ extra: true },
		{ generatedAt: "yesterday" },
		{ life: {} },
		{ infra: { ...s.infra, health: { ...s.infra.health, value: 1 } } },
	])
		assert.equal(snapshot.safeParse({ ...s, ...patch }).success, false);
});
test("unknown is never healthy", () => {
	const f = fixture("normal").infra.health;
	assert.equal(statusOf({ ...f, value: null }), "不明");
	assert.equal(statusOf({ ...f, severity: "unknown" }), "不明");
	assert.equal(statusOf({ ...f, status: "error" }), "取得エラー");
});
