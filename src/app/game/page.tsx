"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { MoveSquare } from "@/model/square";
import { useCurrentPlayer, useGameStore } from "../../store/game-store";
import { URL_HOME } from "../../vars";
import BoardComponent from "../components/board";
import FitToScreen from "../components/fit-to-screen";
import GameOverOverlay from "../components/game-over-overlay";
import LeftBar from "../components/left-bar";
import PawnsLayer from "../components/pawns-layer";
import SquareC from "../components/square";
import DiceResultModal from "../components/turn-result-modal";
import Button from "../components/ui/button";
import { LABEL_BACK_TO_HOME, LABEL_NO_GAME_FOUND } from "../texts";

export default function Page() {
  const router = useRouter();
  // Game state store
  const game = useGameStore((state) => state.game);
  const actions = useGameStore((state) => state.actions);

  // UI state store
  const isModalOpen = useGameStore((state) => state.isModalOpen);
  const isDiceModalOpen = useGameStore((state) => state.isDiceModalOpen);
  const isRolling = useGameStore((state) => state.isRolling);
  const diceResult = useGameStore((state) => state.diceResult);
  const modalDiceResult = useGameStore((state) => state.modalDiceResult);
  const actionType = useGameStore((state) => state.actionType);
  const actionData = useGameStore((state) => state.actionData);
  const playerWhoRolledName = useGameStore(
    (state) => state.playerWhoRolledName,
  );
  const startPosition = useGameStore((state) => state.startPosition);
  const newPosition = useGameStore((state) => state.newPosition);

  // Player state store
  const currentPlayer = useCurrentPlayer();

  // Effects
  useEffect(() => {
    actions.loadGame();
  }, [actions]);

  const handleDeleteGame = () => {
    actions.deleteGame();
    router.push(URL_HOME);
  };

  // Memoize posizioni dei giocatori
  const playersPositions = useMemo(
    () =>
      game
        ? game.getPlayers().map((player) => ({
            id: String(player.getId()),
            name: player.getName(),
            position: game.getPlayerPosition(player),
            pawn: player.getPawn(),
          }))
        : [],
    [game],
  );

  const size = game ? game.getBoard().getSquares().length : 0;
  const squaresC = useMemo(
    () =>
      game
        ? game
            .getBoard()
            .getSquares()
            .map((el, index) =>
              SquareC({
                number: el.getNumber(),
                squareType:
                  index === 0
                    ? "first"
                    : index === size - 1
                      ? "last"
                      : el.getType(),
                moveValue: el instanceof MoveSquare ? el.moveValue : undefined,
              }),
            )
        : [],
    [game, size],
  );

  // Render del gioco
  if (!game) {
    return (
      <div className="ui-text-dark flex h-96 flex-col items-center justify-center">
        <p className="ui-text-title m-4">{LABEL_NO_GAME_FOUND}</p>
        <Button onClick={() => router.push(URL_HOME)} color="blue">
          {LABEL_BACK_TO_HOME}
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-6 flex items-start justify-center gap-8 p-4">
      <div className="flex-shrink-0">
        {currentPlayer && (
          <LeftBar
            currentPlayer={currentPlayer}
            playersPositions={playersPositions}
            gameEnded={game.isGameEnded()}
            winnerName={game.getWinner()?.getName()}
            onPlayTurnClick={actions.openDiceModal}
            onDeleteGame={handleDeleteGame}
            gameInstance={game.toJSON()}
            showDiceRoll={isDiceModalOpen}
            diceRollProps={{
              onRollDice: actions.playTurn,
              isRolling,
              diceResult: modalDiceResult,
              onContinue: actions.continueAfterDice,
              currentPlayerName: playerWhoRolledName || "",
            }}
          />
        )}
      </div>
      <FitToScreen>
        <div className="relative">
          {BoardComponent({
            squares: squaresC,
            cols: 5,
          })}
          <PawnsLayer
            players={playersPositions}
            currentPlayerId={
              currentPlayer ? String(currentPlayer.getId()) : null
            }
            cols={5}
            totalSquares={size}
          />
        </div>
      </FitToScreen>
      <DiceResultModal
        isOpen={isModalOpen}
        onClose={actions.closeModal}
        diceResult={diceResult as number}
        actionType={actionType}
        actionData={actionData}
        onResolveBattle={actions.resolveBattle}
        onResolveMime={actions.resolveMime}
        onResolveQuiz={actions.resolveQuiz}
        onResolveBackWrite={actions.resolveBackWrite}
        onResolveFaceEmotion={actions.resolveFaceEmotion}
        onResolveEmotionVideo={actions.resolveEmotionVideo}
        onResolveMusicEmotion={actions.resolveMusicEmotion}
        onResolvePhysicalTest={actions.resolvePhysicalTest}
        onResolveWhatWouldYouDo={actions.resolveWhatWouldYouDo}
        onResolveDictationDraw={actions.resolveDictationDraw}
        allPlayers={game.getPlayers()}
        currentPlayerName={playerWhoRolledName || ""}
        startPosition={startPosition}
        newPosition={newPosition}
        boardSize={game.getBoard().getSquares().length}
      />
      {/* Dopo la chiusura del pannello del dado, così si vede la pedina arrivare */}
      {game.isGameEnded() && !isDiceModalOpen && !isModalOpen && (
        <GameOverOverlay
          winnerName={game.getWinner()?.getName() ?? ""}
          homeLabel="Nuova partita"
        />
      )}
    </div>
  );
}
