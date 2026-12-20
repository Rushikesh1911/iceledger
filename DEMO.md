# IceLedger — Demo Video Walkthrough

**Demo Video:** https://youtu.be/Kjjhf1KjDag

**Total Duration:** 2 minutes 56 seconds

## Demo Timeline

| Timestamp | Duration | Section | What is demonstrated |
|---|---:|---|---|
| 00:00 – 00:22 | 22 sec | Introduction | IceLedger introduction, problem statement, and the concept of transparent water allocation. |
| 00:22 – 00:40 | 18 sec | Overview Dashboard | Water availability, village demand, shortage indicators, and the main dashboard. |
| 00:40 – 01:02 | 22 sec | Interactive Map | Ladakh map visualization showing village allocations under FCFS, Equal Share, and IceLedger policies. |
| 01:02 – 01:39 | 37 sec | Policy Comparison | Side-by-side comparison of all three policies, allocation outcomes, fairness metrics, and water-budget controls. |
| 01:39 – 02:02 | 23 sec | Allocation | IceLedger's two-stage allocation process, guaranteed floors, priority-weighted distribution, and explanations. |
| 02:02 – 02:26 | 24 sec | Seasonal Plan | Eight-week water-release simulation, cumulative allocations, and week-by-week replanning. |
| 02:26 – 02:31 | 5 sec | History | Saved allocation runs, audit records, and approval status. |
| 02:31 – 02:39 | 8 sec | AWS CloudWatch | Structured allocation logs and backend execution monitoring. |
| 02:39 – 02:47 | 8 sec | Amazon DynamoDB | Persistent storage for reservoirs, villages, requests, and allocation history. |
| 02:47 – 02:56 | 9 sec | AWS Amplify | Frontend hosting and deployed application infrastructure. |

## Key Highlights

### Application
- Three allocation policies operating on identical inputs.
- Deterministic, constraint-aware water distribution.
- Interactive village allocation map.
- Explainable allocation decisions.
- Eight-week seasonal planning simulation.
- Persistent allocation history and approval workflow.

### AWS Infrastructure
- **AWS Amplify Gen 3:** Frontend hosting.
- **Amazon API Gateway:** Backend HTTP API.
- **AWS Lambda:** Server-side allocation engine.
- **Amazon DynamoDB:** Persistent application data.
- **Amazon CloudWatch:** Backend logs and audit visibility.
- **AWS IAM:** Controlled service permissions.

## Core Design Principle

AI does not decide who gets water. The deterministic TypeScript allocation engine calculates every allocation, while AWS provides the infrastructure to execute, persist, and monitor those decisions.

**IceLedger — Every drop accounted for. Every allocation explained.**
