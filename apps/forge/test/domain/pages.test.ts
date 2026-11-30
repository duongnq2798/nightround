import { describe, expect, it } from 'vitest';
import { readWithComments } from '../../src/domain/pages';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// Task 12 Step 2b: the panel's first state waited on the issue read and then on the comment read.
describe('readWithComments', () => {
  it('starts the comment read before the issue read returns', async () => {
    const issue = deferred<{ key: string } | null>();
    let commentsStarted = false;
    const both = readWithComments(
      () => issue.promise,
      async () => {
        commentsStarted = true;
        return ['c1'];
      },
    );
    expect(commentsStarted).toBe(true);
    issue.resolve({ key: 'NRT-1' });
    await expect(both).resolves.toEqual({ issue: { key: 'NRT-1' }, comments: ['c1'] });
  });

  it('returns null for a missing issue even when the comment read failed', async () => {
    const both = readWithComments(
      async () => null,
      async () => {
        throw new Error('404 comments');
      },
    );
    await expect(both).resolves.toBeNull();
  });

  it('fails when the issue is there but its comments cannot be read', async () => {
    const both = readWithComments(
      async () => ({ key: 'NRT-1' }),
      async () => {
        throw new Error('500 comments');
      },
    );
    await expect(both).rejects.toThrow('500 comments');
  });
});
