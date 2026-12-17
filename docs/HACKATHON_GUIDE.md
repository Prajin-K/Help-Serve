# Winter Hacks — Hackathon Reference Guide

Source: [wemakedevs.org/aws/winter](https://www.wemakedevs.org/aws/winter#fast-track)

## Key Details

- **Event:** Winter Hacks (Event #03 · Bharat Builds Tour) by WeMakeDevs × AWS Builder Center
- **Format:** Fully online, across India
- **Eligibility:** University students in India, aged 18+
- **Team Size:** 1 to 4 members (free to enter; teammates can be from different universities/cities)
- **Timeline (IST):**
  - **Thu, Dec 17, 2026 · 8:00 AM:** Clock starts — form a team, pick an idea, create the repo
  - **Fri, Dec 18, 2026:** Build day (Discord community support)
  - **Sat, Dec 19, 2026:** Get it working end-to-end, start demo video
  - **Sun, Dec 20, 2026 · Midnight (12:00 AM):** Submissions close (repo, writeup, and demo video under 3 minutes)

## Mandatory Student Verification

- Must verify university enrollment on **AWS Builder Center** (via SheerID, ~2 minutes, free, no credit card).
- Can be completed **before or after** submitting your project.
- Unlocks $579 in student rewards; faking student status results in disqualification and permanent ban.

## Fast-Track Interviews at Amazon

- **Top 10 students** from top-performing projects are put forward to Amazon's University Talent Acquisition Team.
- **Benefit:** Skip the initial screening round (your project stands in for it) for a **6-month internship** or **full-time role**.
- **Eligibility:** Pre-final year (**2028**) and final year (**2027**) students.
- Winning a cash/credit prize is neither required nor sufficient on its own for fast-track selection.

## Prizes

- **Total Prize Pool:** ₹10 lakh in AWS credits across the top 8 teams
  - **1st Place:** $3,000 in AWS credits
  - **2nd–8th Place:** $1,000 × 7 in AWS credits
- **Everyone who submits:** Certificate of participation

## Judging Criteria

1. **Idea and Impact:** Who is it for and why would they use it this winter/festive season?
2. **Built on AWS (Mandatory for prizes):** Uses AWS cloud services and/or AWS open-source tools. Local and cloud-deployed projects are scored with the same care.
3. **Design and Usability:** Clear to pick up and easy for someone outside your team to navigate.
4. **The Execution:** Does it work? One feature that runs reliably beats five half-finished ones.
5. **The Demo Video (< 3 minutes):** No live demo — the recorded video is what judges see. Show what it does, who it's for, and where AWS fits.

## Allowed AWS Stack

- **Open Source (can run locally, no AWS account needed):** Strands Agents, PartyRock, SAM CLI, LocalStack, Finch, EKS Anywhere, Firecracker, Corretto, OpenSearch, Cedar
- **AWS Cloud Services (Free Tier gives up to $200 credits for new accounts):** Lambda, API Gateway, EC2, Lightsail, Amplify, ECS/Fargate, S3, DynamoDB, RDS, Cognito, SageMaker AI, EventBridge, Step Functions, Transcribe, SNS

## Official Example Ideas

1. **Fog Mode:** Two-leg train delay & connection risk alerting (`EventBridge`, `Lambda`, `DynamoDB`, `SNS`)
2. **Shaadi Seating Solver:** Constraint-based winter wedding seating & last-minute RSVP adjustment (`Amplify`, `Step Functions`, `Lambda`)
3. **Clear Air Window:** Campus cricket practice planner comparing nearby vs. stale smog/AQI readings (`EventBridge`, `Lambda`, `DynamoDB`, `Amplify`)
4. **Andaaz Se:** Convert cooking commentary (e.g., making gajar ka halwa) into a structured beginner recipe (`Transcribe`, `Strands Agents`, `S3`)
5. **Blanket Run:** Coordinate winter clothing donations, shelter requests, and volunteer pickups without double-claiming (`Amplify`, `Lambda`, `DynamoDB`)
6. **Secret Santa, Sorted:** Multi-city gift exchange with exclusions, wishlists, and late dropouts (`Amplify`, `Cognito`, `Lambda`, `DynamoDB`)
