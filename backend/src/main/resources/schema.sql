CREATE TABLE IF NOT EXISTS tf_session (session_id varchar(64) PRIMARY KEY, ordinal bigint NOT NULL, world text NOT NULL);
CREATE TABLE IF NOT EXISTS tf_event (session_id varchar(64) NOT NULL, seq bigint NOT NULL, event_id varchar(100) NOT NULL UNIQUE,
    envelope text NOT NULL, PRIMARY KEY (session_id, seq));
CREATE TABLE IF NOT EXISTS tf_promotion (promotion_id varchar(100) PRIMARY KEY, session_id varchar(64) NOT NULL,
    agent_id varchar(100) NOT NULL, from_floor varchar(20) NOT NULL, evaluation_id varchar(200) NOT NULL,
    UNIQUE (session_id, agent_id, from_floor, evaluation_id));
CREATE TABLE IF NOT EXISTS tf_rookie (promotion_id varchar(100) PRIMARY KEY, session_id varchar(64) NOT NULL, agent_id varchar(100) NOT NULL);
CREATE TABLE IF NOT EXISTS tf_order (client_order_id varchar(100) PRIMARY KEY, session_id varchar(64) NOT NULL, order_id varchar(100) NOT NULL);
CREATE TABLE IF NOT EXISTS tf_fill (broker varchar(30) NOT NULL, fill_id varchar(120) NOT NULL, PRIMARY KEY (broker, fill_id));
CREATE TABLE IF NOT EXISTS tf_effect (effect_key varchar(300) PRIMARY KEY);
CREATE TABLE IF NOT EXISTS tf_round (session_id varchar(64) NOT NULL, round_index int NOT NULL, PRIMARY KEY (session_id, round_index));
CREATE TABLE IF NOT EXISTS tf_call (call_id varchar(100) PRIMARY KEY, session_id varchar(64) NOT NULL);
CREATE TABLE IF NOT EXISTS tf_idempotency (idem_key varchar(200) PRIMARY KEY, request_hash varchar(64) NOT NULL, status int NOT NULL, response text NOT NULL);
