# Data issues

The engineer files are a raw export from another system. Each issue found while validating them, and exactly what I did about it. The raw files stay untouched in `data/raw/`.

| # | Record | Field | Problem | What I did | Why |
|---|--------|-------|---------|------------|-----|
| 1 | Sofia Lindqvist | time_zone | Value is CET, an abbreviation, not an IANA zone like the other 9 | Map to Europe/Berlin in the clean seed file | CET has no city and may be treated as a fixed offset. Berlin has the same offset and daylight saving dates, so routing is the same for any Central European city. The city is an assumption. |
| 2 | Tunde Bakare | severities | Empty. An L1 with no severities listed | Treat as no severities allowed: excluded from routing and flagged for confirmation | Defaulting to all severities could send a Sev 1 to an engineer nobody cleared. Excluding is the safe default and is easy to reverse in the seed file. |
| 3 | Carla Mendes | skills | kafka is not in the skill catalogue, which has kafka-integration | Map to kafka-integration, proficiency 3 | Same skill as Omar's. Left unmapped, she would never match a case that needs it. |
| 4 | Arjun Nair | skills | security-access:6 is outside the 1 to 5 proficiency scale in the brief | Cap at 5 | A 6 would give him extra weight in scoring. Capping keeps his top rating without breaking the scale. Assumption, flagged. |
| 5 | Dev Raman | email | Dev.Raman@Example.com has capital letters, but the time off file has dev.raman@example.com | Lowercase all emails and match case insensitively | Emails are not case sensitive. Without this, his time off would not link to him. |
| 6 | Dev Raman | time off end | End 2027-03-15 is before start 2027-03-19 | Read as swapped: 2027-03-15 to 2027-03-19, a full sick week. Flagged to confirm | An end before a start is impossible. Both readings (full week or only the 19th) put him off on 19 March, the day S3 arrives, so S3 is the same either way. |
| 7 | Omar Haddad | time off | Has clock times and says local time, while other rows are whole dates | Convert to UTC using Europe/Berlin: 2027-03-17 11:00 to 16:00 UTC | Berlin is on UTC+1 that day (daylight saving starts 28 March). Time off must be compared in one time zone. |
| 8 | Ada Park, Mei Tanaka, Dev Raman | time off | Date only values, unclear if the end date is included | End date is inclusive, through the end of that day in the agent's local time | Vacation to 19 March means away on the 19th. |
| 9 | Liam O'Connor | working_hours | Shift 22:00 to 06:00 ends before it starts, so it crosses midnight | Keep as is. The engine treats it as starting on a working day and ending the next morning | Rejecting it as invalid would exclude him always. Needs a test. |
| 10 | Arjun Nair | working_hours | Works Sun to Thu instead of Mon to Fri | Keep as is. Store working days per agent | Not an error. The engine must not assume Mon to Fri. |
| 11 | Carla Mendes | working_hours | Works Mon to Thu, a four day week unlike the others | Keep as is, flagged to confirm | Could be intended or a typo. She is off on Fridays, which matters for S3 (a Friday). |
| 12 | All engineers | working_hours, skills, severities | Several values packed into one text field, for example "Mon to Fri 09:00 to 17:00" and "sev2, sev3" | Split into separate fields and rows in the seed files | Needed to filter and rank in ClickHouse. |
