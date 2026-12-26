/* istanbul ignore file */

import { z } from "zod";
import { type BaseContext } from "clipanion";
import nock from "nock";

import { Writable } from "node:stream";
import { type IPackage } from "../../shared/src/package/package.js";
import {
    AbstractReport,
    type IReportConfig,
    type IReportContext,
    type SingleReportMethodSignature
} from "../../shared/src/reports/Report.js";
import { type PackageVersion } from "../../shared/src/visitors/visitor.js";
import { DumpPackageProvider } from "../../node/src/providers/folder.js";
import type { ILogger } from "../../shared/src/loggers/ILogger.js";
import { MockProvider, type IMockPackageJson } from "./mocks.js";
import { ReportService } from "../../shared/src/reports/ReportService.js";
import type { IPackageJsonProvider } from "../../shared/src/providers/provider.js";
import { NodeHost } from "../../node/src/host/NodeHost.js";

class TestWritable extends Writable {
    private static readonly _pattern = [
        "[\\u001B\\u009B][[\\]()#;?]*(?:(?:(?:(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]+)*|[a-zA-Z\\d]+(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]*)*)?\\u0007)",
        "(?:(?:\\d{1,4}(?:;\\d{0,4})*)?[\\dA-PR-TZcf-ntqry=><~]))"
    ].join("|");

    private static readonly _regex = new RegExp(this._pattern, "g");

    private _output: string = "";

    public get lines(): string[] {
        if (this._output === "") return [];

        //remove ansi escape codes, azure doesn't like them
        const cleaned: string = this._output.replace(TestWritable._regex, "");

        return cleaned.split("\n");
    }

    override _write(
        chunk: any,
        encoding: BufferEncoding,
        callback: (error?: Error | null) => void
    ): void {
        const data: string = chunk.toString();

        this._output += data.toString();

        callback();
    }
}

const pkgType = z.custom<PackageVersion>(input => Array.isArray(input));

const reportSignature = z.custom<SingleReportMethodSignature>(input => true);

const TestReportParams = z.object({
    pkg: pkgType,
    report: reportSignature
});

type ITestReportParams = z.infer<typeof TestReportParams>;

export class TestReport extends AbstractReport<ITestReportParams, IReportConfig> {
    name = `Test Report`;
    configs: IReportConfig;

    constructor(params: ITestReportParams) {
        super(params);

        this.configs = {
            pkg: params.pkg
        };
    }

    async report(pkg: [IPackage], context: IReportContext): Promise<number | void> {
        return this.params.report(pkg, context);
    }

    override validate(): z.ZodType<ITestReportParams> {
        return TestReportParams;
    }
}

export interface ITestReportNoValidationParams {
    foo: string;
}

export class TestReportNoValidation extends AbstractReport<ITestReportNoValidationParams> {
    name = `Test Report No Validation`;
    configs: IReportConfig;

    constructor(params: ITestReportNoValidationParams) {
        super(params);

        this.configs = {
            pkg: [params.foo]
        };
    }

    async report([pkg]: [IPackage], context: IReportContext): Promise<void> {}
}

interface IMockContext {
    mockContext: BaseContext;
    stdout: TestWritable;
    stderr: TestWritable;
}

export function createMockContext(): IMockContext {
    const stdout = new TestWritable();
    const stderr = new TestWritable();
    const mockContext: BaseContext = {
        stdin: process.stdin,
        stdout,
        stderr,
        colorDepth: 8,
        env: {}
    };

    return {
        mockContext,
        stdout,
        stderr
    };
}

export function setupRegistryMocks(
    folder: string,
    registryUrl = `https://registry.npmjs.com`
): nock.Scope {
    const provider = new DumpPackageProvider(folder);

    const scope = nock(registryUrl)
        .persist()
        .get(/.*/)
        .reply(async (request: Request): Promise<[number, unknown]> => {
            const url = new URL(request.url);
            const [name, version] = url.pathname.split(`/`).filter(part => part !== ``);

            if (name && version) {
                return [200, await provider.getPackageJson(name, version)];
            } else if (name && !version) {
                const data = await provider.getPackageMetadata(name);

                if (data) {
                    return [200, data];
                }
            }

            return [500, `NO DATA AVAILABLE [Name: ${name} | Version: ${version}]`];
        });

    return scope;
}

export class MockLogger implements ILogger {
    constructor(
        private readonly scopes: string[] = [],
        private readonly logsRef: string[] = []
    ) {}

    get logs(): string[] {
        return this.logsRef;
    }

    start(): void {
        // no-op
    }

    stop(): void {
        // no-op
    }

    log(msg: string): void {
        this.logsRef.push(this.format(msg));
    }

    error(msg: string): void {
        this.logsRef.push(this.format(msg));
    }

    reset(): void {
        this.logsRef.length = 0;
    }

    scope(name: string): ILogger {
        return new MockLogger([...this.scopes, name], this.logsRef);
    }

    private format(msg: string): string {
        if (this.scopes.length === 0) {
            return msg;
        }

        const prefix = this.scopes.map(s => `[${s}]`).join("");
        return `${prefix} ${msg}`;
    }
}

export type ReportServiceContext<
    T extends AbstractReport<any> | readonly AbstractReport<any>[] = AbstractReport<any>[]
> = {
    reportService: ReportService;
    stdout: TestWritable;
    stderr: TestWritable;
    reports: T;
};

type ReportServiceFactory<C extends new (...args: any[]) => AbstractReport<any>> = {
    <T extends ConstructorParameters<C>[]>(
        ...args: T
    ): ReportServiceContext<{ [K in keyof T]: InstanceType<C> }>;
    (...args: ConstructorParameters<C>): ReportServiceContext<InstanceType<C>>;
};

export function createReportServiceFactory<C extends new (...args: any[]) => AbstractReport<any>>(
    ctor: C,
    mockPkgsOrProvider: IMockPackageJson[] | IPackageJsonProvider
): ReportServiceFactory<C> {
    const provider = Array.isArray(mockPkgsOrProvider)
        ? new MockProvider(mockPkgsOrProvider)
        : mockPkgsOrProvider;

    type ReportConstructorArgs = ConstructorParameters<C>;
    type ReportInstance = InstanceType<C>;

    function factory<T extends ReportConstructorArgs[]>(
        ...args: T
    ): ReportServiceContext<{ [K in keyof T]: ReportInstance }>;
    function factory(...args: ReportConstructorArgs): ReportServiceContext<ReportInstance>;
    function factory(...args: unknown[]): unknown {
        const { stdout, stderr } = createMockContext();
        const isSingleArg = !(Array.isArray(args) && args.every(arg => Array.isArray(arg)));
        const reportConfigs = isSingleArg ? [args] : args;

        const reports = reportConfigs.map(config => {
            const report = new ctor(...config);
            report.provider = provider;
            return report;
        });

        const reportService = new ReportService(
            {
                reports
            },
            new NodeHost(stdout, stderr)
        );

        return {
            reportService,
            stdout,
            stderr,
            reports: isSingleArg ? reports[0] : reports
        };
    }

    return factory;
}
