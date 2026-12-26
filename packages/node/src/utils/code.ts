import { SyntaxKind, type Node } from "typescript/ast";
import { API } from "typescript/sync";

export class CodeAnalyzer {
    private _statements = 0;
    private _imports = 0;
    private _exports = 0;

    get imports(): number {
        return this._imports;
    }

    get exports(): number {
        return this._exports;
    }

    get statements(): number {
        return this._statements;
    }

    private constructor(src: string) {
        using api = new API();
        using file = api.createSourceFile(`/_filename.ts`, src);

        this._walk(file.sourceFile);
    }

    private _walk(sourceFile: Node): void {
        const walk = (node: Node): void => {
            this._statements++;

            if (node.kind === SyntaxKind.PropertyAccessExpression) {
                const [first, , third] = node.getChildren();

                if (first?.getText() === `module` && third?.getText() === `exports`) {
                    this._exports++;
                }
            }

            if (node.kind === SyntaxKind.CallExpression) {
                const [first] = node.getChildren();

                if (first?.getText() === `require`) {
                    this._imports++;
                }
            }

            node.forEachChild(walk);
        };

        walk(sourceFile);
    }

    /*public static FromFile(filePath: string): CodeAnalyzer {
        throw new Error(`Not Implemented`);
    }*/

    public static FromString(src: string): CodeAnalyzer {
        return new CodeAnalyzer(src);
    }

    //istanbul ignore next
    public statistics(): void {
        console.log(`todo statistics`);
        console.log(`Statements:`, this._statements);
        console.log(`Imports:`, this._imports);
        console.log(`Exports:`, this._exports);
    }
}
