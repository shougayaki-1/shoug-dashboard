/** Minutes after midnight JST. The device brightness and sleep policy stay external. */
export type DisplayConfig = Readonly<{
	dayMinute: number;
	dimMinute: number;
	blankMinute: number;
	drift: boolean;
}>;

export const defaults: DisplayConfig = {
	dayMinute: 7 * 60,
	dimMinute: 22 * 60,
	blankMinute: 23 * 60,
	drift: true,
};

const path = [
	[0, 0],
	[2, 0],
	[2, 2],
	[0, 2],
	[-2, 2],
	[-2, 0],
	[-2, -2],
	[0, -2],
	[2, -2],
] as const;

type Display = {
	phase: "day" | "dim" | "blank";
	x: number;
	y: number;
	clock: string;
};

/** Recompute directly from wall time so suspended tabs never replay missed ticks. */
export function displayAt(
	now: Date,
	config: DisplayConfig = defaults,
): Display {
	const { dayMinute, dimMinute, blankMinute, drift } = config;
	if (
		![dayMinute, dimMinute, blankMinute].every(Number.isInteger) ||
		dayMinute < 0 ||
		dayMinute >= dimMinute ||
		dimMinute >= blankMinute ||
		blankMinute > 1440 ||
		typeof drift !== "boolean"
	)
		throw new RangeError("Invalid display schedule");

	// JST is UTC+09:00. Avoid parsing localized hours or using the host timezone.
	const jst = new Date(now.getTime() + 9 * 3600000);
	if (!Number.isFinite(jst.getTime())) throw new RangeError("Invalid clock");
	const minute = jst.getUTCHours() * 60 + jst.getUTCMinutes();
	const phase =
		minute < dayMinute || minute >= blankMinute
			? "blank"
			: minute >= dimMinute
				? "dim"
				: "day";
	const [x, y] =
		phase === "blank" || !drift
			? path[0]
			: path[Math.floor((minute - dayMinute) / 5) % path.length];
	const weekday = "日月火水木金土"[jst.getUTCDay()];
	const clock = `${jst.getUTCMonth() + 1}月${jst.getUTCDate()}日 ${weekday} ${jst.toISOString().slice(11, 16)}`;
	return { phase, x, y, clock };
}
