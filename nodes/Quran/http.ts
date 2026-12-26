import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INode,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';

type Context = IExecuteFunctions | ILoadOptionsFunctions;

interface FullResponse {
	statusCode: number;
	headers: IDataObject;
	body: unknown;
}

const CLIP_ATTEMPTS = 20;
const CLIP_WAIT_LIMIT_SECONDS = 10;

async function send(context: Context, options: IHttpRequestOptions): Promise<FullResponse> {
	return (await context.helpers.httpRequest({
		...options,
		headers: { 'User-Agent': 'n8n-nodes-quran (https://quran.ws)', ...options.headers },
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as FullResponse;
}

/** The three services answer an error as `{ error: { message, hint } }` or `{ error: "…" }`. */
export function errorText(body: unknown): { message?: string; hint?: string } {
	let parsed = body;
	if (Buffer.isBuffer(parsed)) {
		parsed = parsed.toString('utf8');
	} else if (parsed instanceof ArrayBuffer) {
		parsed = Buffer.from(parsed).toString('utf8');
	}
	if (typeof parsed === 'string') {
		try {
			parsed = JSON.parse(parsed);
		} catch {
			return {};
		}
	}
	const error = (parsed as IDataObject | undefined)?.error;
	if (typeof error === 'string') {
		return { message: error };
	}
	const { message, hint } = (error ?? {}) as { message?: string; hint?: string };
	return { message, hint };
}

function fail(node: INode, response: FullResponse, itemIndex?: number): never {
	const { message, hint } = errorText(response.body);
	const retryAfter = response.headers?.['retry-after'];
	throw new NodeApiError(node, { statusCode: response.statusCode } as JsonObject, {
		message: message ?? `The service answered with status ${response.statusCode}`,
		description: hint ?? (retryAfter ? `Try again after ${retryAfter} seconds.` : undefined),
		httpCode: String(response.statusCode),
		itemIndex,
	});
}

/** Keeps the errors of this node as they are, and wraps the others, such as a lost connection. */
export function toNodeError(node: INode, error: unknown, itemIndex: number) {
	if (error instanceof NodeApiError || error instanceof NodeOperationError) {
		return error;
	}
	return new NodeApiError(node, error as JsonObject, { itemIndex });
}

export async function getJson<T>(
	context: Context,
	url: string,
	qs: IDataObject = {},
	itemIndex?: number,
): Promise<T> {
	const response = await send(context, { url, qs, method: 'GET', json: true });
	if (response.statusCode !== 200) {
		fail(context.getNode(), response, itemIndex);
	}
	return response.body as T;
}

export async function getFile(
	context: IExecuteFunctions,
	url: string,
	fileName: string,
	mimeType: string,
	itemIndex: number,
	qs: IDataObject = {},
) {
	const response = await send(context, { url, qs, method: 'GET', encoding: 'arraybuffer' });
	if (response.statusCode !== 200) {
		fail(context.getNode(), response, itemIndex);
	}
	return await context.helpers.prepareBinaryData(
		Buffer.from(response.body as ArrayBuffer),
		fileName,
		mimeType,
	);
}

/** A clip that is not ready answers 202 while the server cuts it, then 302 with its address. */
export async function getClipUrl(
	context: IExecuteFunctions,
	url: string,
	ayah: string,
	itemIndex: number,
): Promise<string> {
	for (let attempt = 0; attempt < CLIP_ATTEMPTS; attempt++) {
		const response = await send(context, {
			url,
			qs: { ayah },
			method: 'GET',
			json: true,
			disableFollowRedirect: true,
		});
		if (response.statusCode === 302) {
			return new URL(String(response.headers.location), url).toString();
		}
		if (response.statusCode !== 202) {
			fail(context.getNode(), response, itemIndex);
		}
		const wait = Number(response.headers['retry-after']) || 3;
		await sleep(Math.min(wait, CLIP_WAIT_LIMIT_SECONDS) * 1000);
	}
	throw new NodeOperationError(context.getNode(), 'The audio clip is not ready yet', {
		description: 'The server is still cutting it. Run the node again in a minute.',
		itemIndex,
	});
}
