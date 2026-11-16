import { Awaitable } from '../../types/awaitable.type';

export class Debouncer {

    private timeout?: ReturnType<typeof setTimeout>;
    private pending = Promise.resolve();
    private resolve?: () => void;
    private reject?: (reason?: unknown) => void;
    private callbackPending = Promise.resolve();

    constructor(private readonly milliseconds: number, private readonly callback?: () => Awaitable<any>) { }

    public reset(): void {
        if (!this.resolve) this.pending = new Promise((resolve, reject) => {
            this.resolve = resolve;
            this.reject = reject;
        });
        clearTimeout(this.timeout);
        this.timeout = setTimeout(() => void this.flush().catch(() => { }), this.milliseconds);
    }

    public await(): Promise<void> {
        return this.pending;
    }

    public cancel(): void {
        clearTimeout(this.timeout);
        this.timeout = undefined;
        const resolve = this.resolve;
        this.resolve = undefined;
        this.reject = undefined;
        resolve?.();
    }

    public async flush(): Promise<void> {
        if (!this.resolve) return;
        clearTimeout(this.timeout);
        this.timeout = undefined;
        const resolve = this.resolve;
        const reject = this.reject;
        this.resolve = undefined;
        this.reject = undefined;
        const run = async () => {
            try {
                await this.callback?.();
                resolve();
            } catch (error) {
                reject?.(error);
                throw error;
            }
        };
        const callback = this.callbackPending.then(run, run);
        this.callbackPending = callback.catch(() => { });
        await callback;
    }

}
