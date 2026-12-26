import { describe, test, expect, beforeAll } from "vitest";
import * as path from "node:path";

import { FileSystemPackageProvider } from "../../src/providers/folder.js";

describe(`NodeModulesProvider Tests`, () => {
    let provider: FileSystemPackageProvider;

    beforeAll(() => {
        const destination = path.join(
            "packages",
            "node",
            "tests",
            "data",
            "testproject1",
            "node_modules"
        );
        provider = new FileSystemPackageProvider(destination);
    });

    test.each([
        { name: "js-tokens", version: "4.0.0" },
        { name: "loose-envify", version: "1.4.0" },
        { name: "object-assign", version: "4.1.1" },
        { name: "prop-types", version: "15.7.2" },
        { name: "react-is", version: "16.8.6" },
        { name: "react", version: "16.8.6" },
        { name: "scheduler", version: "0.13.6" }
    ])(`Found "$name" dependency`, async ({ name, version }) => {
        const dep = await provider.getPackageJson(name, version);

        expect(dep.name).toBe(name);
        expect(dep.version).toBe(version);
    });

    test(`Throws on missing package in getPackageByVersion`, async () => {
        expect.assertions(1);

        try {
            await provider.getPackageJson("doesntexist", "1.0.0");
        } catch (e) {
            expect(e).toBeInstanceOf(Error);
        }
    });
});
