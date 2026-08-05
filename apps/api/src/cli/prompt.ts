import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

/**
 * Interactive prompts for the bootstrap CLI.
 *
 * Password input is masked so it never appears on screen, and because it is
 * typed rather than passed as an argument it never reaches shell history or a
 * file on disk.
 */
export async function ask(
  question: string,
  options: { required?: boolean; default?: string } = {},
): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const suffix = options.default ? ` [${options.default}]` : '';

  try {
    for (;;) {
      const answer = await new Promise<string>((resolve) =>
        rl.question(`${question}${suffix}: `, resolve),
      );
      const value = answer.trim() || options.default || '';
      if (value || !options.required) return value;
      process.stdout.write('  This value is required.\n');
    }
  } finally {
    rl.close();
  }
}

export async function askPassword(question: string): Promise<string> {
  let muted = false;

  const mutableOutput = new Writable({
    write(chunk, _encoding, callback) {
      if (!muted) process.stdout.write(chunk);
      callback();
    },
  });

  const rl = createInterface({
    input: process.stdin,
    output: mutableOutput,
    terminal: true,
  });

  try {
    const answer = await new Promise<string>((resolve) => {
      rl.question(`${question}: `, resolve);
      muted = true;
    });
    process.stdout.write('\n');
    return answer;
  } finally {
    muted = false;
    rl.close();
  }
}

export async function askConfirm(question: string): Promise<boolean> {
  const answer = await ask(`${question} (yes/no)`, { required: true });
  return ['y', 'yes'].includes(answer.toLowerCase());
}
