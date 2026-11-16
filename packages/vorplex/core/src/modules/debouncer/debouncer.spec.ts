import { Debouncer } from './debouncer';

describe(Debouncer.name, () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('resolves after resets stop for the specified duration', async () => {
        const debouncer = new Debouncer(100);
        debouncer.reset();
        const pending = debouncer.await();

        await vi.advanceTimersByTimeAsync(50);
        debouncer.reset();
        await vi.advanceTimersByTimeAsync(99);

        expect(debouncer.await()).toBe(pending);
        expect(vi.getTimerCount()).toBe(1);

        await vi.advanceTimersByTimeAsync(1);
        await expect(pending).resolves.toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('starts a new wait after resolving', async () => {
        const debouncer = new Debouncer(100);
        debouncer.reset();
        const first = debouncer.await();

        await vi.advanceTimersByTimeAsync(100);
        debouncer.reset();

        expect(debouncer.await()).not.toBe(first);
    });

    it('can flush a pending wait', async () => {
        const debouncer = new Debouncer(100);
        debouncer.reset();
        const pending = debouncer.await();

        debouncer.flush();

        await expect(pending).resolves.toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('settles a cancelled wait', async () => {
        const debouncer = new Debouncer(100);
        debouncer.reset();
        const pending = debouncer.await();

        debouncer.cancel();

        await expect(pending).resolves.toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('runs another callback when reset during an asynchronous callback', async () => {
        let finish: (() => void) | undefined;
        const callback = vi.fn(() => new Promise<void>(resolve => finish = resolve));
        const debouncer = new Debouncer(100, callback);
        debouncer.reset();
        const first = debouncer.await();

        await vi.advanceTimersByTimeAsync(100);
        debouncer.reset();
        const second = debouncer.await();
        finish?.();
        await first;
        await vi.advanceTimersByTimeAsync(100);

        expect(callback).toHaveBeenCalledTimes(2);
        finish?.();
        await second;
    });
});
