import { useEffect, useRef, useState } from "react";
import type { LastMoveInfo } from "@/types/session";
import { ACTION_LABELS } from "./action-labels";
import Dice from "./dice";
import Button from "./ui/button";

// Secondi prima di andare avanti da soli quando compare l'avviso
export const AUTO_ADVANCE_SECONDS = 5;

// Avviso per chi resta sul risultato senza premere Avanti: tocca a lui, o la
// partita è andata avanti e sta giocando qualcun altro
export type RollResultNotice =
  | { kind: "your-turn" }
  | { kind: "other-playing"; playerName: string };

type PlayerRollResultViewProps = {
  diceResult: number;
  moveInfo: LastMoveInfo | null;
  notice?: RollResultNotice | null;
  onContinue: () => void;
};

// Conto alla rovescia che riparte quando cambia l'avviso; a zero va avanti
function useAutoAdvance(noticeKey: string | null, onDone: () => void) {
  const [secondsLeft, setSecondsLeft] = useState(AUTO_ADVANCE_SECONDS);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    setSecondsLeft(AUTO_ADVANCE_SECONDS);
    if (noticeKey === null) return;
    const startedAt = Date.now();
    const interval = setInterval(() => {
      const left =
        AUTO_ADVANCE_SECONDS - Math.floor((Date.now() - startedAt) / 1000);
      if (left <= 0) {
        clearInterval(interval);
        onDoneRef.current();
      } else {
        setSecondsLeft(left);
      }
    }, 250);
    return () => clearInterval(interval);
  }, [noticeKey]);

  return secondsLeft;
}

export default function PlayerRollResultView(props: PlayerRollResultViewProps) {
  const skipTurn = props.diceResult === 0;
  const notice = props.notice ?? null;
  const noticeKey =
    notice === null
      ? null
      : notice.kind === "your-turn"
        ? "your-turn"
        : `other-playing:${notice.playerName}`;
  const secondsLeft = useAutoAdvance(noticeKey, props.onContinue);

  return (
    <div className="ui-text-dark my-8 flex min-h-screen flex-col items-center justify-center gap-6 p-8 text-center">
      {skipTurn ? (
        <p className="ui-text-subtitle text-red-600">Turno saltato!</p>
      ) : (
        <>
          <Dice isRolling={false} result={props.diceResult} />
          <p className="ui-text-subtitle">
            Hai tirato un <strong>{props.diceResult}</strong>!
          </p>
          {props.moveInfo && (
            <div className="ui-border-dark w-full max-w-sm bg-gray-100 p-4 text-center">
              <p className="ui-text-normal">
                Sei atterrato sulla casella{" "}
                <strong>{props.moveInfo.squareNumber}</strong>
                {props.moveInfo.squareType !== "normal" &&
                  props.moveInfo.squareType !== "move" && (
                    <>
                      {" "}
                      ·{" "}
                      {ACTION_LABELS[props.moveInfo.squareType] ??
                        props.moveInfo.squareType}
                    </>
                  )}
              </p>
            </div>
          )}
        </>
      )}
      {notice && (
        <div
          role="alert"
          data-testid="roll-notice"
          className="ui-border-dark w-full max-w-sm bg-yellow-300 p-4 text-center"
        >
          <p className="ui-text-subtitle">
            {notice.kind === "your-turn" ? (
              "Tocca a te!"
            ) : (
              <>
                Sta giocando <strong>{notice.playerName}</strong>!
              </>
            )}
          </p>
        </div>
      )}
      <Button
        color="blue"
        onClick={props.onContinue}
        className="mx-0 w-full max-w-sm"
      >
        {/* Con l'avviso, i secondi che mancano al passaggio automatico */}
        {notice ? `Avanti (${secondsLeft})` : "Avanti"}
      </Button>
    </div>
  );
}
