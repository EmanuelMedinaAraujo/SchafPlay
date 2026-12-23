import { useState } from "react";
import { GameState, Language, PlayerAction, PlayerActionType } from "../types";
import { declarationLabel, gameLabel, signed, translations } from "../lib/i18n";
import { CheckIcon, TrophyIcon } from "./icons";
import OrderSlip from "./OrderSlip";
import RoundCardsPopup from "./RoundCardsPopup";

interface RoundOverScreenProps {
  state: GameState;
  language: Language;
  myPlayerId: string;
  onAction: (action: PlayerAction) => void;
}

/** Shared by the round and list summaries: who is ready, and the standings. */
export function summaryInfo(state: GameState, myPlayerId: string) {
  return {
    others: state.players.filter((player) => player.isHuman && player.id !== myPlayerId),
    iAmReady: Boolean(state.readyState[myPlayerId]),
    sortedByScore: [...state.players].sort((a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0)),
  };
}

export default function RoundOverScreen({ state, language, myPlayerId, onAction }: RoundOverScreenProps) {
  const result = state.lastResult;
  const t = translations[language];
  const [cardsOpen, setCardsOpen] = useState(false);
  if (!result) return null;

  const { others, iAmReady, sortedByScore } = summaryInfo(state, myPlayerId);
  // The last round shows its summary first; readying up then reveals the list
  // summary rather than dealing a new round (#27).
  const isLastRound = state.roundNumber >= state.totalRounds;

  // Ramsch (#11) has no declaring side — the headline names the key player
  // (the loser who pays all, or a Durchmarsch winner who takes all) instead.
  const ramsch = result.ramsch;
  const ramschName = ramsch ? state.players.find((player) => player.id === ramsch.playerId)?.name ?? "" : "";
  const headline = ramsch
    ? `${ramschName} ${ramsch.isDurchmarsch ? t.ramschDurchmarsch : t.ramschLoses} · ${result.declarerPoints} ${t.points}`
    : `${result.declarerWon ? t.declarersWin : t.defendersWin} · ${result.declarerPoints}:${result.defenderPoints} ${t.points}`;
  // Stoß/Retour doubling, if any: shown as "· Stoß ×2" / "· Retour ×4".
  const stossSuffix =
    result.stossMultiplier && result.stossMultiplier > 1
      ? ` · ${result.stossMultiplier >= 4 ? t.retour : t.stoss} ×${result.stossMultiplier}`
      : "";
  const detail = ramsch
    ? `${t.game}: ${gameLabel(language, result.contract.type)}${
        ramsch.jungfrauIds.length > 0 ? ` · ${ramsch.jungfrauIds.length}× ${t.jungfrau}` : ""
      }`
    : `${t.game}: ${declarationLabel(language, result.contract)}${
        result.isSchwarz ? ` · ${t.schwarz}` : result.isSchneider ? ` · ${t.schneider}` : ""
      }${result.laufende > 0 ? ` · ${result.laufende} ${t.laufende}` : ""}${stossSuffix}`;

  return (
    <>
    <div className="round-over-overlay">
      <OrderSlip className="round-over" title={<><TrophyIcon /> {t.roundOver}</>}>
        <p className="round-headline">{headline}</p>
        <p className="muted">{detail}</p>

        <h3>{t.standings}</h3>
        <div className="score-grid">
          {sortedByScore.map((player) => {
            const change = result.scoreChanges[player.id] ?? 0;
            const total = state.scores[player.id] ?? 0;
            return (
              <div key={player.id} className={result.winnerIds.includes(player.id) ? "winner" : ""}>
                <strong>{player.name}</strong>
                <span className={change >= 0 ? "pos" : "neg"}>
                  {change >= 0 ? "+" : ""}
                  {change}
                </span>
                <small>Σ {signed(total)}</small>
              </div>
            );
          })}
        </div>

        <div className="round-over-footer">
          <button className="secondary-button" onClick={() => setCardsOpen(true)} type="button">
            {t.showCards}
          </button>
          <div className="muted round-over-status">
            {others.map(({ id, name }) => <div key={id}>{name}: {state.readyState[id] ? `✓ ${t.isReady}` : `… ${t.notReady}`}</div>)}
          </div>
        </div>
        <button
          className="primary-button"
          onClick={() => onAction({ type: PlayerActionType.READY_NEXT, playerId: myPlayerId })}
          disabled={iAmReady}
          type="button"
        >
          {iAmReady ? <CheckIcon size={18} /> : null}
          {iAmReady ? t.readyWaiting : isLastRound ? t.toFinalStandings : t.ready}
        </button>
      </OrderSlip>
    </div>
    {cardsOpen && (
      <RoundCardsPopup
        players={state.players}
        tricks={state.tricks}
        contract={result.contract}
        language={language}
        onClose={() => setCardsOpen(false)}
      />
    )}
    </>
  );
}
