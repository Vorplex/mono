import { $Path, State } from '@vorplex/core';
import { JsDelivr } from '../npm/jsdelivr/jsdelivr.util';

type BundlerRuntime = {
    build: typeof import('esbuild-wasm').build;
    initialize?: () => Promise<void>;
};

export class Bundler {

    private static runtime?: BundlerRuntime;

    public static use(runtime: BundlerRuntime): void {
        Bundler.runtime = runtime;
        Bundler.initialize[':state'] = undefined;
    }

    private static async getRuntime(): Promise<BundlerRuntime> {
        if (!Bundler.runtime) {
            const { build, initialize } = await import('esbuild-wasm');
            Bundler.runtime = {
                build,
                initialize: () => initialize({
                    wasmURL: $Path.join(JsDelivr.url, 'esbuild-wasm@0.25.12', 'esbuild.wasm'),
                }),
            };
        }
        return Bundler.runtime;
    }

    private static async initialize() {
        const initialized: State<'initializing' | 'initialized'> = (Bundler.initialize[':state'] ??= new State());
        if (initialized.value === undefined) {
            initialized.update('initializing');
            try {
                const runtime = await Bundler.getRuntime();
                await runtime.initialize?.();
                initialized.update('initialized');
            } catch (error) {
                initialized.update(undefined);
                throw error;
            }
        }
        await initialized.until((initialized) => initialized.value === 'initialized');
    }

    public static async bundle(options: {
        path: string;
        script: string;
        sourcemaps?: boolean;
        resolve: (event: { namespace: string; importerPath: string; importPath: string, relative: boolean }) => Promise<{ namespace: string } | { path?: string; content: string }>;
    }) {
        await Bundler.initialize();
        const runtime = await Bundler.getRuntime();
        const result = await runtime.build({
            stdin: {
                contents: options.script,
                resolveDir: '/',
                loader: 'ts',
            },
            plugins: [
                {
                    name: 'module-loader-resolver',
                    setup: (build) => {
                        const files: Record<string, string> = {};
                        build.onResolve({ filter: /.*/ }, async (args) => {
                            const relative = args.path.startsWith('.') || args.path.startsWith('/');
                            const importerPath = args.importer === '<stdin>' ? options.path : args.importer;
                            const importPath = relative ? $Path.join(importerPath, `../${args.path}`) : args.path;
                            const resolved = await options.resolve({
                                namespace: args.path,
                                importerPath,
                                importPath,
                                relative,
                            });
                            if (!resolved) {
                                return {
                                    path: importPath,
                                    namespace: 'mock',
                                };
                            }
                            if ('content' in resolved) {
                                const resolvedPath = resolved.path ?? importPath;
                                files[resolvedPath] = resolved.content;
                                return {
                                    path: resolvedPath,
                                    namespace: 'virtual',
                                };
                            }
                            return {
                                path: resolved.namespace,
                                external: true,
                            };
                        });

                        build.onLoad({ filter: /.*/, namespace: 'virtual' }, (args) => {
                            const loaders = {
                                '.tsx': 'tsx',
                                '.ts': 'ts',
                                '.js': 'js',
                                '.jsx': 'jsx',
                                '.css': 'css',
                                '.json': 'json',
                            };
                            const extension = $Path.getExtension(args.path);
                            const loader = loaders[extension];
                            const file = files[args.path];
                            delete files[args.path];
                            return { contents: file, loader };
                        });

                        build.onLoad({ filter: /.*/, namespace: 'mock' }, (args) => {
                            return { contents: 'export default {}' };
                        });
                    },
                },
            ],
            sourcemap: options.sourcemaps ? 'inline' : false,
            mainFields: ['browser', 'module', 'main'],
            conditions: ['browser', 'import', 'module'],
            bundle: true,
            format: 'cjs',
            target: 'esnext',
            platform: 'browser',
            minify: !options.sourcemaps,
            treeShaking: !options.sourcemaps,
            logLevel: 'silent',
            write: false,
        });
        return result.outputFiles[0].text;
    }
}
