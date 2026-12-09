import { verifyArtifacts } from '../src/artifacts.ts';
try {
  console.log(JSON.stringify(verifyArtifacts(process.argv[2] ?? 'out')));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
