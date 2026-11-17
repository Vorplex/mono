import { Bundler, JsDelivr, type JsDelivrStorageDefinition } from '@vorplex/compiler';
import { InMemoryStorage } from '@vorplex/core';
import { Command, CommanderError } from 'commander';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DRX } from '../src/drx';

async function registerCompileCommand(program: Command) {
    program
        .command('compile')
        .description('Compile a DRX HTML entrypoint and its imports into deployable files')
        .argument('<entry.html>', 'DRX HTML entrypoint')
        .option('-o, --out <path>', 'output directory', 'dist')
        .action(async (entry: string, options: { out: string }) => {
            const entryPath = resolve(entry);
            const entryDirectory = dirname(entryPath);
            const source = await readFile(entryPath, 'utf8');

            const { DOMParser, Node } = new JSDOM().window;
            Object.assign(globalThis, { DOMParser, Node });
            Bundler.use({ build });
            JsDelivr.cache = new InMemoryStorage<JsDelivrStorageDefinition>();
            const read = async (path: string): Promise<Uint8Array> => {
                if (path.startsWith('http://') || path.startsWith('https://')) {
                    const response = await fetch(path);
                    if (!response.ok) throw new Error(`Failed to read "${path}": ${response.status} ${response.statusText}`);
                    return new Uint8Array(await response.arrayBuffer());
                }
                const filePath = path.startsWith('file:')
                    ? fileURLToPath(path)
                    : isAbsolute(path) ? path : resolve(entryDirectory, path);
                return readFile(filePath);
            };

            const document = await DRX.load(source, read);
            const files = await DRX.compile(document);
            const outputRoot = resolve(options.out);
            for (const file of files.sort((left, right) => left.path.localeCompare(right.path))) {
                const { path, data } = file;
                const target = resolve(outputRoot, path);
                const targetRelativePath = relative(outputRoot, target);
                if (targetRelativePath.startsWith('..') || isAbsolute(targetRelativePath)) {
                    throw new Error(`Refusing to write output path outside "${outputRoot}": ${path}`);
                }
                await mkdir(dirname(target), { recursive: true });
                await writeFile(target, data);
            }
            console.log(`Wrote ${files.length} files to ${outputRoot}`);
        });
}

export async function main(): Promise<number> {
    const program = new Command()
        .name('drx')
        .description('Compile DRX applications')
        .showHelpAfterError()
        .exitOverride();
    registerCompileCommand(program);
    try {
        await program.parseAsync(process.argv.length > 2 ? process.argv : [...process.argv, '--help']);
        return 0;
    } catch (error) {
        if (error instanceof CommanderError) return error.exitCode;
        const message = error instanceof Error && process.env.DRX_DEBUG ? error.stack : error instanceof Error ? error.message : String(error);
        console.error(`drx: ${message}`);
        return 1;
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    process.exitCode = await main();
}
