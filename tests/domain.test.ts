import assert from "node:assert/strict";
import { test } from "node:test";
import {
	admitMockDecision,
	elapsedMockTime,
	makeMockClock,
	pending,
	rememberMockDecision,
	snapshot,
	statusOf,
} from "../src/domain.ts";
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

test("pending approval count never treats inaccessible facts as zero or known", () => {
	const base = fixture("approval");
	for (const status of ["stale", "unavailable", "error"] as const) {
		for (const value of [base.dev.approvals.value, []]) {
			const s = fixture("approval");
			s.dev.approvals = { ...s.dev.approvals, status, value };
			assert.equal(pending(s), null);
		}
	}
	const unknown = fixture("approval");
	unknown.dev.approvals.severity = "unknown";
	assert.equal(pending(unknown), null);
	const missing = fixture("approval");
	missing.dev.approvals.value = null;
	assert.equal(pending(missing), null);
	assert.equal(pending(fixture("normal"))?.length, 0);
	assert.equal(pending(base, Number.NaN), null);
});

test("mock admission rechecks exact request, expiry, current fact and authentication", () => {
	const s = fixture("approval");
	const r = s.dev.approvals.value?.[0];
	assert(r);
	const expiry = Date.parse(r.expiresAt);
	assert.equal(admitMockDecision(s, r, "承認", false, expiry - 1), undefined);
	assert.equal(admitMockDecision(s, r, "承認", true, expiry), undefined);
	assert.equal(admitMockDecision(s, r, "承認", true, expiry + 1), undefined);
	assert.equal(
		admitMockDecision(s, r, "承認", true, Date.parse(s.generatedAt) - 1),
		undefined,
	);
	assert.equal(admitMockDecision(s, r, "承認", true, Number.NaN), undefined);
	assert.equal(admitMockDecision(s, r, "実行", true, expiry - 1), undefined);
	assert.equal(
		admitMockDecision(s, { ...r, revision: "v0" }, "承認", true, expiry - 1),
		undefined,
	);
	assert.equal(
		admitMockDecision(s, { ...r, id: "other" }, "承認", true, expiry - 1),
		undefined,
	);
	for (const invalid of ["expired", "superseded", "recorded"] as const) {
		assert.equal(
			admitMockDecision(fixture(invalid), r, "承認", true, expiry - 1),
			undefined,
		);
	}
	for (const status of ["stale", "unavailable", "error"] as const) {
		const held = fixture("approval");
		held.dev.approvals.status = status;
		assert.equal(
			admitMockDecision(held, r, "承認", true, expiry - 1),
			undefined,
		);
	}
	const unknown = fixture("approval");
	unknown.dev.approvals.severity = "unknown";
	assert.equal(
		admitMockDecision(unknown, r, "承認", true, expiry - 1),
		undefined,
	);
	const duplicate = fixture("approval");
	duplicate.dev.approvals.value = [r, { ...r, id: "other" }];
	assert.equal(
		admitMockDecision(duplicate, r, "承認", true, expiry - 1),
		undefined,
	);
	const low = fixture("approval");
	low.dev.approvals.value = [{ ...r, risk: "low" }];
	assert.equal(
		admitMockDecision(low, r, "承認", false, expiry - 1)?.choice,
		"承認",
	);
	assert.equal(pending(s, expiry)?.length, 0);
});

test("first mock decision wins even if two candidates were prepared before render", () => {
	const s = fixture("approval");
	const r = s.dev.approvals.value?.[0];
	assert(r);
	const at = Date.parse(s.generatedAt);
	const a = admitMockDecision(s, r, "承認", true, at);
	const b = admitMockDecision(s, r, "却下", true, at + 1);
	assert(a && b);
	const saved = rememberMockDecision(undefined, a);
	assert.equal(rememberMockDecision(saved, b), a);
	assert.deepEqual(a, {
		id: r.id,
		revision: r.revision,
		choice: "承認",
		actor: "デモ担当",
		time: new Date(at).toISOString(),
	});
	assert.notEqual(rememberMockDecision(saved, { ...b, revision: "v2" }), a);
});

test("mock elapsed time crosses expiry and never moves backwards if wall clock reverses", () => {
	const s = fixture("approval");
	const r = s.dev.approvals.value?.[0];
	assert(r);
	const start = Date.parse(s.generatedAt);
	const elapsed = Date.parse(r.expiresAt) - start;
	const expired = elapsedMockTime(start, elapsed, elapsed - 100);
	assert.equal(admitMockDecision(s, r, "承認", true, expired), undefined);
	assert.equal(elapsedMockTime(start, -1000, elapsed - 100, expired), expired);
	assert.equal(elapsedMockTime(start, 0, elapsed, start), expired);
});

test("one mock scenario clock does not reset on style replacement or backwards wall jumps", () => {
	const s = fixture("approval");
	const start = Date.parse(s.generatedAt);
	let wall = 100;
	let steady = 200;
	const clock = makeMockClock(
		start,
		() => wall,
		() => steady,
	);
	assert.equal(clock(), start);
	const r = s.dev.approvals.value?.[0];
	assert(r);
	wall += Date.parse(r.expiresAt) - start;
	const expired = clock();
	assert.equal(admitMockDecision(s, r, "承認", true, expired), undefined);
	// The replacement style receives the same clock; the previous elapsed
	// time is retained even if wall time is corrected backwards.
	wall = 0;
	steady += 1;
	const replacementClock = clock;
	assert.equal(replacementClock(), expired);
	assert.equal(
		admitMockDecision(s, r, "却下", true, replacementClock()),
		undefined,
	);
});
