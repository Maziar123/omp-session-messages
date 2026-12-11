import { spawn } from "node:child_process";

export interface ClipboardCommand {
	readonly command: string;
	readonly args: readonly string[];
}

export type ClipboardRunner = (command: ClipboardCommand, text: string) => Promise<boolean>;

export function pickClipboardCommand(
	env: NodeJS.ProcessEnv,
	platform: NodeJS.Platform = process.platform,
): ClipboardCommand | undefined {
	if (env.WAYLAND_DISPLAY !== undefined && env.WAYLAND_DISPLAY.length > 0) {
		return { command: "wl-copy", args: [] };
	}
	if (env.DISPLAY !== undefined && env.DISPLAY.length > 0) {
		return { command: "xclip", args: ["-selection", "clipboard"] };
	}
	if (platform === "darwin") return { command: "pbcopy", args: [] };
	return undefined;
}

export async function copyTextToClipboard(
	text: string,
	options: { env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform; run?: ClipboardRunner } = {},
): Promise<boolean> {
	const command = pickClipboardCommand(options.env ?? process.env, options.platform ?? process.platform);
	if (command === undefined) return false;
	const run = options.run ?? runClipboardCommand;
	try {
		return await run(command, text);
	} catch {
		return false;
	}
}

function runClipboardCommand(command: ClipboardCommand, text: string): Promise<boolean> {
	const { promise, resolve } = Promise.withResolvers<boolean>();
	let settled = false;
	const settle = (value: boolean): void => {
		if (settled) return;
		settled = true;
		resolve(value);
	};

	try {
		const child = spawn(command.command, [...command.args], { shell: false, stdio: ["pipe", "ignore", "ignore"] });
		child.once("error", () => settle(false));
		child.once("close", (code) => settle(code === 0));

		const stdin = child.stdin;
		if (stdin === null) {
			settle(false);
			return promise;
		}
		stdin.on("error", () => settle(false));
		stdin.end(text);
	} catch {
		settle(false);
	}
	return promise;
}
