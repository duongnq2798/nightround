export interface Io {
  out(text: string): void;
  err(text: string): void;
  setExitCode(code: number): void;
}

export const processIo: Io = {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
  setExitCode: (code) => {
    process.exitCode = code;
  },
};
