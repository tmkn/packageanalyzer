import { describe, test, expect, beforeAll, vi, afterAll } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

import nock from "nock";

import type { IPackage } from "../../../shared/src/package/package.js";
import { createTarAttachment, type ITarData } from "../../src/attachments/TarAttachment.js";
import { createMockPackage, type IMockPackageJson } from "../../../test-utils/src/mocks.js";

describe(`TarAttachment Tests`, () => {
    const logStub = {
        logger: function () {}
    };

    beforeAll(() => {
        vi.useFakeTimers();
        nock.disableNetConnect();
    });

    test(`downloads tarball and extracts content`, async () => {
        const tgzPath = path.join("packages", "node", "tests", "data", "js-tokens-4.0.0.tgz");

        const scope = nock("https://example.com").get("/").replyWithFile(200, tgzPath, {
            "Content-Type": "application/gzip"
        });

        const tarAttachment = createTarAttachment();

        const pkgJson: IMockPackageJson = {
            dist: {
                tarball: `https://example.com`,
                shasum: `1234`
            }
        };

        const p: IPackage = createMockPackage(pkgJson);

        const data = await tarAttachment({ p, ...logStub });

        expect(data.files.size).toBe(5);
        expect(scope.isDone()).toBe(true);
    });

    test(`uses cache`, async () => {
        const cache: Map<string, ITarData> = new Map();
        const tarAttachment = createTarAttachment(cache);
        const p: IPackage = createMockPackage({});

        //init cache
        cache.set(p.fullName, {
            files: new Map([
                [`file1`, `content1`],
                [`file2`, `content2`]
            ])
        });

        const data = await tarAttachment({ p, ...logStub });

        expect.assertions(1);
        expect(data.files.size).toBe(2);
    });

    test(`throws on missing tarball url`, async () => {
        const tarAttachment = createTarAttachment();
        const p: IPackage = createMockPackage({});

        await expect(tarAttachment({ p, ...logStub })).rejects.toThrow();
    });

    test(`throws on unsuccessful HTTP response`, async () => {
        nock("https://example.com").get("/").reply(404);

        const tarAttachment = createTarAttachment();
        const p: IPackage = createMockPackage({
            dist: {
                tarball: `https://example.com`,
                shasum: `1234`
            }
        });

        await expect(tarAttachment({ p, ...logStub })).rejects.toThrow(
            `Failed to download tarball: HTTP 404`
        );
    });

    afterAll(() => {
        nock.cleanAll();
        nock.enableNetConnect();
        vi.useFakeTimers();
    });
});
