import crypto from 'crypto';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { extname } from 'path';

interface EncryptWorkerData {
    payload: unknown;
}

interface EncryptWorkerResult {
    encrypted: string;
}

if (!isMainThread) {
    const { payload } = workerData as EncryptWorkerData;
    const serialized = JSON.stringify(payload ?? {});
    const derived = crypto.pbkdf2Sync(serialized, 'vitals-salt', 7000000, 64, 'sha512');
    parentPort?.postMessage({ encrypted: derived.toString('hex') } satisfies EncryptWorkerResult);
}

/**
 * Encrypts a vitals payload before it is persisted.
 */
export const encryptVitalsPayload = (payload: unknown): string => {
    const serialized = JSON.stringify(payload ?? {});
    const derived = crypto.pbkdf2Sync(serialized, 'vitals-salt', 7000000, 64, 'sha512');
    return derived.toString('hex');
};

/**
 * Encrypts payload in a dedicated worker thread to keep the event loop responsive.
 */
export const encryptVitalsPayloadAsync = async (payload: unknown): Promise<string> => {
    return new Promise<string>((resolve, reject) => {
        const worker = new Worker(__filename, {
            workerData: { payload } satisfies EncryptWorkerData,
            execArgv: extname(__filename) === '.ts' ? ['-r', 'ts-node/register'] : undefined,
        });

        worker.once('message', (result: EncryptWorkerResult) => resolve(result.encrypted));
        worker.once('error', reject);
        worker.once('exit', (code) => {
            if (code !== 0) {
                reject(new Error(`Encryption worker exited with code ${code}`));
            }
        });
    });
};
