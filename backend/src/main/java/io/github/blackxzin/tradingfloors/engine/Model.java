package io.github.blackxzin.tradingfloors.engine;

import com.fasterxml.jackson.annotation.JsonIgnore;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Mutable state of one replay session. Field names are the JSON names of the contract. */
public final class Model {

    private Model() {
    }

    /** Configurable limits and thresholds; stored with the session so a restart keeps the same rules. */
    public static final class Rules {
        public BigDecimal initialLimit = new BigDecimal("50.00");
        public BigDecimal globalLimit = new BigDecimal("300.00");
        public List<BigDecimal> ladder = List.of(new BigDecimal("25.00"), new BigDecimal("35.00"),
                new BigDecimal("50.00"));
        public BigDecimal maxLossPct = new BigDecimal("0.30");
        public BigDecimal lossPct = new BigDecimal("0.20");
        public BigDecimal cautiousFactor = new BigDecimal("0.50");
        public int roundSteps = 24;
        public int minTrades = 3;
        public BigDecimal maxDrawdown = new BigDecimal("10.00");
        public int consistency = 2;
        public int confidentStreak = 3;
        public int demotionFailedRounds = 2;
        /** Added to an agent's cap by each promotion; lost on demotion. Zero turns it off. */
        public BigDecimal promotionBonus = new BigDecimal("100.00");

        public void setLiveAgentRisk(BigDecimal agentBudget, BigDecimal maxAgentLoss) {
            if (agentBudget == null || agentBudget.signum() <= 0 || maxAgentLoss == null
                    || maxAgentLoss.signum() <= 0 || maxAgentLoss.compareTo(agentBudget) > 0) {
                throw new IllegalStateException("Invalid live agent risk limits");
            }
            initialLimit = agentBudget;
            maxLossPct = maxAgentLoss.divide(agentBudget, 8, java.math.RoundingMode.HALF_UP);
            ladder = List.of(agentBudget);
            promotionBonus = BigDecimal.ZERO;
        }

        public BigDecimal getPromotionBonus() {
            return promotionBonus;
        }

        public void setPromotionBonus(BigDecimal promotionBonus) {
            this.promotionBonus = promotionBonus;
        }

        public BigDecimal getInitialLimit() {
            return initialLimit;
        }

        public void setInitialLimit(BigDecimal initialLimit) {
            this.initialLimit = initialLimit;
        }

        public BigDecimal getGlobalLimit() {
            return globalLimit;
        }

        public void setGlobalLimit(BigDecimal globalLimit) {
            this.globalLimit = globalLimit;
        }

        public List<BigDecimal> getLadder() {
            return ladder;
        }

        public void setLadder(List<BigDecimal> ladder) {
            this.ladder = ladder;
        }

        public BigDecimal getMaxLossPct() {
            return maxLossPct;
        }

        public void setMaxLossPct(BigDecimal maxLossPct) {
            this.maxLossPct = maxLossPct;
        }

        public BigDecimal getLossPct() {
            return lossPct;
        }

        public void setLossPct(BigDecimal lossPct) {
            this.lossPct = lossPct;
        }

        public BigDecimal getCautiousFactor() {
            return cautiousFactor;
        }

        public void setCautiousFactor(BigDecimal cautiousFactor) {
            this.cautiousFactor = cautiousFactor;
        }

        public int getRoundSteps() {
            return roundSteps;
        }

        public void setRoundSteps(int roundSteps) {
            this.roundSteps = roundSteps;
        }

        public int getMinTrades() {
            return minTrades;
        }

        public void setMinTrades(int minTrades) {
            this.minTrades = minTrades;
        }

        public BigDecimal getMaxDrawdown() {
            return maxDrawdown;
        }

        public void setMaxDrawdown(BigDecimal maxDrawdown) {
            this.maxDrawdown = maxDrawdown;
        }

        public int getConsistency() {
            return consistency;
        }

        public void setConsistency(int consistency) {
            this.consistency = consistency;
        }

        public int getConfidentStreak() {
            return confidentStreak;
        }

        public void setConfidentStreak(int confidentStreak) {
            this.confidentStreak = confidentStreak;
        }

        public int getDemotionFailedRounds() {
            return demotionFailedRounds;
        }

        public void setDemotionFailedRounds(int demotionFailedRounds) {
            this.demotionFailedRounds = demotionFailedRounds;
        }

        /** Validates the configured risk rules without assuming the eventual live-account balance. */
        void validateConfiguration() {
            boolean ok = initialLimit.signum() > 0 && globalLimit.signum() > 0
                    && roundSteps > 0 && minTrades >= 1 && consistency >= 1 && confidentStreak >= 1
                    && demotionFailedRounds >= 1 && maxDrawdown.signum() >= 0 && !ladder.isEmpty() && ladder.get(0).signum() > 0 && fraction(maxLossPct)
                    && fraction(lossPct) && fraction(cautiousFactor) && promotionBonus.signum() >= 0;
            for (int i = 1; ok && i < ladder.size(); i++) {
                ok = ladder.get(i).compareTo(ladder.get(i - 1)) > 0;
            }
            if (ok) {
                BigDecimal top = initialLimit.max(ladder.get(ladder.size() - 1));
                ok = top.compareTo(globalLimit) <= 0;
            }
            if (!ok) {
                throw new IllegalStateException("Invalid trading rules");
            }
        }

        /** Fails when allocations do not fit the account or any cap exceeds the open-margin ceiling. */
        void validate(BigDecimal account, int seats) {
            validateConfiguration();
            BigDecimal top = initialLimit.max(ladder.get(ladder.size() - 1));
            // Allocations (all seats at the top limit) fit the account; aggregate margin remains under globalLimit.
            if (account == null || account.signum() <= 0 || globalLimit.compareTo(account) > 0
                    || top.multiply(BigDecimal.valueOf(seats)).compareTo(account) > 0) {
                throw new IllegalStateException("Invalid trading rules");
            }
        }

        private static boolean fraction(BigDecimal v) {
            return v.signum() > 0 && v.compareTo(BigDecimal.ONE) <= 0;
        }
    }

    public record Round(String roundId, int index, Instant startTime, Instant endTime, String status) {
    }

    public record Allocation(String agentId, BigDecimal limit, BigDecimal marginUsed, BigDecimal exposure) {
    }

    public static final class World {
        public Rules rules = new Rules();
        public Round round;
        public String mode = "REPLAY";
        /** Why the backend latched the global pause; null when a person paused or nothing is paused. */
        public String haltReason;
        /** Daily loss reached: close every position. */
        public boolean flatten;
        public String day;
        public BigDecimal dayEquity;
        /** LIVE only, from the broker: balance first seen by this session, then the latest balance and equity. */
        public BigDecimal initialBalance;
        public BigDecimal brokerBalance;
        public BigDecimal brokerEquity;
        public String sessionId;
        public String status = "PAUSED";
        public int speed = 1;
        public int step;
        public Instant simTime;
        public Instant startTime;
        public Instant endTime;
        public boolean globalPause;
        public long lastSeq;
        public int counter;
        public List<Desk> desks = new ArrayList<>();
        public List<Agent> agents = new ArrayList<>();
        public Map<String, Portfolio> portfolios = new LinkedHashMap<>();
        public Map<String, Budget> budgets = new LinkedHashMap<>();
        public List<Order> orders = new ArrayList<>();
        public List<Fixtures.News> liveNews = new ArrayList<>();
        public Map<String, Object> newsFeed = new LinkedHashMap<>();
        public List<String> relayedNewsIds = new ArrayList<>();
        public List<String> pendingNewsRelayIds = new ArrayList<>();
        public List<Hypothesis> hypotheses = new ArrayList<>();
        public List<TestRun> tests = new ArrayList<>();
        public List<Message> messages = new ArrayList<>();
        public List<Call> calls = new ArrayList<>();
        public Map<String, AgentRecord> records = new LinkedHashMap<>();
        public Map<String, String> hypothesisKeys = new LinkedHashMap<>();

        public Agent agent(String id) {
            return agents.stream().filter(a -> a.agentId.equals(id)).findFirst().orElse(null);
        }

        public String nextId(String prefix) {
            return prefix + "_" + sessionId.substring(4) + "_" + (++counter);
        }

        @JsonIgnore
        public Replay getReplay() {
            return new Replay(sessionId, status, simTime, speed, startTime, endTime);
        }
    }

    public record Replay(String sessionId, String status, Instant simTime, int speed, Instant startTime,
                         Instant endTime) {
    }

    public static final class Desk {
        public String deskId;
        public String floor;
        public int index;
    }

    public static final class Agent {
        public String agentId;
        public String name;
        public String personality;
        public String specialty;
        public String floor;
        public String deskId;
        public String state = "NORMAL";
        public String activity = "WORKING";
        /** TRADER operates risk/budgets/orders; SUPPORT does deterministic research/social work only. */
        public String role = "TRADER";
        public String strategyId;
        public String symbol;
        public String displaySymbol;
        public BigDecimal sessionPnl = new BigDecimal("0.00");
        public Instant joinedAt;
        public String noteRef;
        public boolean awaitingLabSeat;
    }

    /** Private bookkeeping, shown only through the agent detail endpoint. */
    public static final class AgentRecord {
        public int closedTrades;
        public BigDecimal peakPnl = BigDecimal.ZERO;
        public BigDecimal maxDrawdown = BigDecimal.ZERO;
        public int violations;
        public int roundViolations;
        public boolean roundActivity;
        public BigDecimal roundStartPnl = new BigDecimal("0.00");
        public int failedStreak;
        public int reviewSinceRound;
        public String reviewId;
        /** State underneath a manual pause; rules update it and resume restores it. */
        public String pausedState;
        /** Position in the queue for a Lab seat (lower first) and the demotion that put the agent there. */
        public int waitingSince;
        public int demotionRound;
        public String demotionId;
        public String lastDecision;
        public List<Map<String, Object>> stateHistory = new ArrayList<>();
        public List<Map<String, Object>> budgetHistory = new ArrayList<>();
        public List<Criterion> criteria = new ArrayList<>();
    }

    public static final class Position {
        public String symbol;
        public String side;
        public BigDecimal volume;
        public BigDecimal avgPrice;
        public BigDecimal unrealizedPnl = new BigDecimal("0.00");
        public BigDecimal margin;
        /** Broker position ticket and the order that opened it: how the account is reconciled. */
        public String positionId;
        public String openClientOrderId;
    }

    public static final class Portfolio {
        public String agentId;
        public BigDecimal virtualBalance;
        public BigDecimal realizedPnl = new BigDecimal("0.00");
        public BigDecimal unrealizedPnl = new BigDecimal("0.00");
        public BigDecimal fees = new BigDecimal("0.00");
        public BigDecimal marginUsed = new BigDecimal("0.00");
        public List<Position> positions = new ArrayList<>();
    }

    public static final class Budget {
        public String agentId;
        public String roundId;
        public BigDecimal limit;
        public BigDecimal balance;
        public BigDecimal nextLimit;
        /** Part of {@code limit} that came from promotions; the ladder applies to the rest. */
        public BigDecimal bonus = new BigDecimal("0.00");
        /** Granted by the promotion {@code bonusFrom}, added to the cap when the next round opens. */
        public BigDecimal pendingBonus = new BigDecimal("0.00");
        public String bonusFrom;
        public BigDecimal maxLoss;
        public BigDecimal effectiveLimit;
        public BigDecimal lossUsed = new BigDecimal("0.00");
        public int approvedStreak;
        public BigDecimal marginUsed = new BigDecimal("0.00");
    }

    public record Rejection(String code, String message) {
    }

    public static final class Order {
        public String orderId;
        public String clientOrderId;
        public String agentId;
        public String symbol;
        public String side;
        public BigDecimal volume;
        public BigDecimal requestedPrice;
        public BigDecimal avgFillPrice;
        public String status;
        public BigDecimal fees = new BigDecimal("0.00");
        public Rejection rejection;
        public String reason;
        public String hypothesisId;
        public String strategyId;
        public int strategyVersion = 1;
        public String broker = "SIMULATOR";
        /** The send intent, persisted before the broker is called. */
        public boolean closing;
        public BigDecimal stopLoss;
        public String positionId;
        public Instant createdAt;
        public Instant updatedAt;
    }

    public record Ref(String kind, String id) {
    }

    public record Message(String messageId, String fromAgentId, String toAgentId, String text, List<Ref> refs,
                          Instant time) {
    }

    public record CallLine(String agentId, String text) {
    }

    /** A phone call between agents: a social action only. {@code endedAt} is null while it is going on. */
    public static final class Call {
        public String callId;
        public String fromAgentId;
        public List<String> toAgentIds = new ArrayList<>();
        public Ref topic;
        public String fromPhone;
        public Instant startedAt;
        public Instant endedAt;
        public String summary;
        public List<CallLine> lines = new ArrayList<>();
        public List<Ref> outcomeRefs = new ArrayList<>();
    }

    public static final class Hypothesis {
        public String hypothesisId;
        public String authorAgentId;
        public String market;
        public String title;
        public String status;
        public List<Ref> evidence = new ArrayList<>();
        public List<String> testIds = new ArrayList<>();
        public String noteRef;
        public Instant updatedAt;
    }

    public record Metrics(int trades, BigDecimal netPnl, BigDecimal maxDrawdown, BigDecimal winRate) {
    }

    public static final class TestRun {
        public String testId;
        public String hypothesisId;
        public String strategyId;
        public int strategyVersion = 1;
        public Instant startedAt;
        public Instant finishedAt;
        public Metrics development;
        public Metrics evaluation;
        public Boolean passed;
        public String noteRef;
    }

    public record Criterion(String code, String label, String required, String current, boolean met) {
    }
}
