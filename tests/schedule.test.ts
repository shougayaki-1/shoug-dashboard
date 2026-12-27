import assert from "node:assert/strict";
import { test } from "node:test";
import { defaults, displayAt } from "../src/schedule.ts";

test("JST transitions are inclusive at the minute, including after suspension", () => {
	for (const [time, expected] of [
		["06:59:59.999", "blank"],
		["07:00:00", "day"],
		["21:59:59.999", "day"],
		["22:00:00", "dim"],
		["22:59:59.999", "dim"],
		["23:00:00", "blank"],
	] as const) {
		assert.equal(
			displayAt(new Date(`2026-01-12T${time}+09:00`)).phase,
			expected,
		);
	}
	assert.equal(
		displayAt(new Date("2026-01-12T01:00:00Z")).clock,
		"1月12日 月 10:00",
	);
	assert.equal(
		displayAt(new Date("2026-12-31T15:00:00Z")).clock,
		"1月1日 金 00:00",
	);
});

test("accelerated 7 days of minute samples keep the duty cycle and bounded drift", () => {
	const start = Date.parse("2028-02-26T00:00:00+09:00");
	const totals = { day: 0, dim: 0, blank: 0 };
	const positions = new Set<string>();
	let previous = "";
	for (let i = 0; i < 7 * 1440; i++) {
		const { phase, x, y } = displayAt(new Date(start + i * 60000));
		totals[phase]++;
		assert([0, 2, -2].includes(x) && [0, 2, -2].includes(y));
		const position = `${x},${y}`;
		if (phase === "blank") assert.equal(position, "0,0");
		else positions.add(position);
		if (i % 5 !== 0) assert.equal(position, previous);
		previous = position;
	}
	assert.deepEqual(totals, {
		day: 7 * 15 * 60,
		dim: 7 * 60,
		blank: 7 * 8 * 60,
	});
	assert.equal(positions.size, 9);
});

test("per-display schedule and motion settings are independent of defaults", () => {
	const now = new Date("2026-01-12T10:15:00+09:00");
	const config = { ...defaults, dimMinute: 615, drift: false };
	assert.deepEqual(displayAt(now, config), {
		phase: "dim",
		clock: "1月12日 月 10:15",
		x: 0,
		y: 0,
	});
	assert.equal(displayAt(now).phase, "day");
	assert.throws(
		() => displayAt(now, { ...config, dayMinute: 615 }),
		RangeError,
	);
	assert.throws(
		() => displayAt(now, { ...config, blankMinute: 1441 }),
		RangeError,
	);
	assert.throws(
		() => displayAt(now, { ...config, dayMinute: 1.1 }),
		RangeError,
	);
	assert.throws(() => displayAt(new Date(Number.NaN)), RangeError);
});
