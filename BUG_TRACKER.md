# Bug tracker

- Resolved: local sandbox DNS prevented downloading the public kit. A scoped permitted download succeeded and all manifest hashes matched.
- Resolved: the first capture inherited a starred row from browser verification. The test now restores an empty saved list before capture.
- Resolved: the verifier compared a string against the vendor helper’s byte array, producing an oversized assertion diagnostic. It now compares raw bytes directly.
- External limitation: the public dev kit deliberately omits the token-radar-01 scoring directory. The official scorer cannot run locally.
