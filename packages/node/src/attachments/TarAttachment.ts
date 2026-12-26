import * as https from "node:https";
import * as tar from "tar";

import {
    classToAttachmentFn,
    type IApplyArgs,
    type IClassAttachment
} from "../../../shared/src/attachments/Attachments.js";

// Process tarball, discard directories and save files to files map.
async function processTar(
    input: AsyncIterable<Uint8Array>,
    files: Map<string, string>
): Promise<void> {
    await tar.list({
        input,
        filter: (_path, entry) => entry.type === "File",
        onEntry: async entry => {
            const file = await entry.text();
            files.set(entry.path, file);
        }
    });
}

export interface ITarData {
    files: Map<string, string>;
}

type TarCache = Map<string, ITarData>;

class TarAttachment implements IClassAttachment<ITarData> {
    constructor(private readonly _cache: TarCache = new Map()) {}

    async apply({ p }: IApplyArgs): Promise<ITarData> {
        const cachedFiles = this._cache.get(p.fullName);

        if (cachedFiles) {
            return cachedFiles;
        }

        const files = new Map<string, string>();
        const url = p.getData(`dist.tarball`);

        if (typeof url !== "string") {
            throw new TypeError(`No tarball url found for ${p.fullName}`);
        }

        await new Promise<void>((resolve, reject) => {
            https
                .get(url, res => {
                    if (res.statusCode !== 200) {
                        res.resume();
                        reject(new Error(`Failed to download tarball: HTTP ${res.statusCode}`));
                        return;
                    }

                    processTar(res, files).then(resolve, reject);
                })
                .on("error", reject);
        });

        const result = { files };

        this._cache.set(p.fullName, result);

        return result;
    }
}

export const createTarAttachment = classToAttachmentFn(TarAttachment);
