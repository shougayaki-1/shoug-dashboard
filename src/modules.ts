import { z } from "zod";
import type { Snapshot } from "./domain.ts";

export const modules = {
	forecast: "時間・週間予報",
	events: "重要な予定",
	tasks: "未完了タスク",
	github: "GitHub",
	ci: "CI / CD",
	usage: "AI 利用枠",
	preview: "映像プレビュー",
	load: "CPU・GPU・RAM",
	storage: "ストレージ",
	models: "Ollama",
} as const;
const id = z.enum(modulesKeys());
export type ModuleId = keyof typeof modules;
export function modulesKeys() {
	return Object.keys(modules) as ModuleId[];
}
export const hiddenSchema = z
	.array(id)
	.max(10)
	.refine((list) => new Set(list).size === list.length)
	.default([]);
export const focused: ModuleId[] = [
	"forecast",
	"github",
	"usage",
	"storage",
	"models",
	"load",
];
export function effectiveHidden(
	s: Snapshot,
	selected: ModuleId[],
): ReadonlySet<string> {
	const all = { ...s.life, ...s.dev, ...s.media, ...s.infra };
	return new Set(
		selected.filter((key) => {
			const item = all[key];
			return (
				item.severity !== "critical" &&
				item.severity !== "warning" &&
				item.status !== "error"
			);
		}),
	);
}
