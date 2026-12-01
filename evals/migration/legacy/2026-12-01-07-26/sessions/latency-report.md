## Per call site

Ordered by TOTAL time contributed, not by P50. A 900ms call made nine times a session costs a user more than a 6s call made once, and optimising the slow-looking one first is how a latency pass ends with nothing to show.

| Call site                 | n  | Model      | Effort | Total  | % time | TTFT p50 | TTFT p95 | Dur p50 | Dur p95 | Dur max | Out p95 | Reason p95 | Cached p50 | Fail | Trunc |
|---------------------------|----|------------|--------|--------|--------|----------|----------|---------|---------|---------|---------|------------|------------|------|-------|
| generateRoadmap           | 6  | gpt-5-mini | medium | 242.0s | 36%    | 19.7s    | 27.0s    | 38.1s   | 46.1s   | 46.1s   | 1613    | 1984       | 0          | —    | —     |
| generatePaths             | 6  | gpt-5-mini | medium | 225.9s | 34%    | 24.3s    | 36.6s    | 35.1s   | 48.4s   | 48.4s   | 1001    | 2944       | 0          | —    | —     |
| generateUnderstandingTurn | 12 | gpt-5-mini | low    | 57.1s  | 9%     | —        | —        | 4.6s    | 5.9s    | 5.9s    | 142     | 256        | 0          | —    | —     |
| analyzeSignals            | 12 | gpt-5-nano | low    | 47.4s  | 7%     | —        | —        | 3.9s    | 5.1s    | 5.1s    | 234     | 640        | 0          | —    | —     |
| extractProfile            | 6  | gpt-5-nano | low    | 37.3s  | 6%     | —        | —        | 6.3s    | 7.8s    | 7.8s    | 380     | 960        | 0          | —    | —     |
| generateOpeningMessage    | 6  | gpt-5-mini | low    | 32.0s  | 5%     | —        | —        | 5.3s    | 5.9s    | 5.9s    | 164     | 256        | 0          | —    | —     |
| streamChatTurn            | 6  | gpt-5-mini | low    | 29.6s  | 4%     | 3.3s     | 5.8s     | 4.6s    | 7.4s    | 7.4s    | 161     | 379        | 0          | —    | 1     |

## Session roll-ups

What a person actually waited for, measured in the browser at the moment the content was on screen.

| Span                            | Measured | n | P50   | P95   | Max   |
|---------------------------------|----------|---|-------|-------|-------|
| Resume upload → first path card | harness  | 6 | 66.2s | 76.8s | 76.8s |
| Path lock → roadmap rendered    | harness  | 6 | 38.1s | 46.1s | 46.1s |

`browser` spans end when React has committed the content. `harness` spans end when the response arrived, so they exclude render and are systematically a little optimistic.

## Sessions

| Metric               | Value   |
|----------------------|---------|
| Sessions observed    | 6       |
| LLM calls            | 54      |
| Calls per session    | 9.0     |
| Cost per session p50 | $0.0183 |
| Cost per session p95 | $0.0197 |
| Total model time     | 671.3s  |

## ⚠ Truncations

Responses that stopped on the length limit. Any non-zero count here is a bug, not a statistic.

| Call site      | Count |
|----------------|-------|
| streamChatTurn | 1     |
