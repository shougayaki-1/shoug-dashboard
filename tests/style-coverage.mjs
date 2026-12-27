import assert from "node:assert/strict";

// Integration-only contract: these checks are added after all three design
// branches are combined. Earlier independent PRs retain their own tests.
const expectedStyles = ["基盤", "apple", "google", "microsoft"];

export async function integratedStyles(select) {
	await select.waitFor({ timeout: 5000 });
	const options = await select.evaluate((element) =>
		Array.from(element.options, (option) => ({
			value: option.value,
			label: option.textContent,
		})),
	);
	assert.deepEqual(
		options.map(({ value }) => value).sort(),
		[...expectedStyles].sort(),
		"Phase 01 integration must contain the foundation and all three designs",
	);
	for (const { value, label } of options) {
		assert.equal(
			label,
			value,
			"Phase 01 integration must expose each design under its exact label",
		);
	}
	return options.map(({ value }) => value);
}
