-- CaseCompass ClickHouse schema (draft, please review and own every choice).
--
-- Modelling idea:
--   ClickHouse is built for fast appends and analytics, not row level updates.
--   For data that changes (agents, skills, time off, accounts, cases) we never
--   UPDATE. We INSERT a new row with a higher `version`. ReplacingMergeTree
--   keeps the newest version per ORDER BY key when background merges run.
--   Merges are not instant, so we always read current state with FINAL (or an
--   argMax query) and filter `is_deleted = 0` after that.
--   Routing decisions are facts that never change, so routing_records is a
--   plain append only MergeTree.

CREATE DATABASE IF NOT EXISTS case_compass;

-- Agent profiles. Key: agent_id.
CREATE TABLE IF NOT EXISTS case_compass.agents
(
    agent_id    String,
    name        String,
    email       String,
    region      LowCardinality(String),                   -- AMER, EMEA, APAC
    timezone    String,                                    -- IANA name, e.g. America/New_York
    level       Enum8('L1' = 1, 'L2' = 2, 'L3' = 3),
    severities  Array(LowCardinality(String)),             -- e.g. ['sev1','sev2']
    work_days   Array(UInt8),                              -- ISO weekday, 1 = Monday ... 7 = Sunday
    work_start  String,                                    -- 'HH:MM' local time
    work_end    String,                                    -- 'HH:MM' local time (may be earlier than start for overnight shifts)
    is_deleted  UInt8 DEFAULT 0,
    version     UInt64,
    updated_at  DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(version)
ORDER BY agent_id;

-- Skill catalogue. Key: skill.
CREATE TABLE IF NOT EXISTS case_compass.skills
(
    skill       String,
    description String DEFAULT '',
    version     UInt64,
    updated_at  DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(version)
ORDER BY skill;

-- Proficiency 1 to 5 per agent and skill. Key: (agent_id, skill).
CREATE TABLE IF NOT EXISTS case_compass.agent_skills
(
    agent_id    String,
    skill       String,
    proficiency UInt8,
    is_deleted  UInt8 DEFAULT 0,
    version     UInt64,
    updated_at  DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(version)
ORDER BY (agent_id, skill);

-- Time off, stored in UTC after converting from the agent's local time.
CREATE TABLE IF NOT EXISTS case_compass.time_off
(
    time_off_id String,
    agent_id    String,
    start_at    DateTime64(3, 'UTC'),
    end_at      DateTime64(3, 'UTC'),
    note        String DEFAULT '',
    is_deleted  UInt8 DEFAULT 0,
    version     UInt64,
    updated_at  DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(version)
ORDER BY (agent_id, time_off_id);

-- Accounts with criticality 0 (not specified) to 5 (very high).
CREATE TABLE IF NOT EXISTS case_compass.accounts
(
    account_id  String,
    name        String,
    criticality UInt8,
    is_deleted  UInt8 DEFAULT 0,
    version     UInt64,
    updated_at  DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(version)
ORDER BY account_id;

-- Cases. received_at is the "now" used for routing (not the real clock).
CREATE TABLE IF NOT EXISTS case_compass.cases
(
    case_id           String,
    account_id        String,
    severity          LowCardinality(String),              -- sev1, sev2, sev3
    required_skills   Array(String),
    received_at       DateTime64(3, 'UTC'),
    status            LowCardinality(String),              -- new, assigned, needs_escalation
    assigned_agent_id Nullable(String),
    version           UInt64,
    updated_at        DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(version)
ORDER BY case_id;

-- Append only: one row per routing decision. Never updated.
CREATE TABLE IF NOT EXISTS case_compass.routing_records
(
    record_id        String,
    case_id          String,
    received_at      DateTime64(3, 'UTC'),
    decided_at       DateTime64(3, 'UTC') DEFAULT now64(3),
    outcome          Enum8('assigned' = 1, 'escalated' = 2),
    target_level     LowCardinality(String),               -- level the rules aimed at first
    assigned_level   LowCardinality(String),               -- level that actually won (after fallback)
    winner_agent_id  Nullable(String),
    used_fallback    UInt8,
    candidates       String,                               -- JSON: every agent considered, with status, reason and score
    explanation      String,                               -- plain language summary for the manager
    rules_version    String
)
ENGINE = MergeTree
ORDER BY (received_at, case_id);
