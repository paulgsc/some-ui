/**
 * The phone's choice of the car's Bluetooth (#3907, C2240): which paired
 * device, when connected, tells Clock the owner is in their car. Choosing is
 * the one time Android is asked for its "nearby devices" permission; with
 * none chosen, nothing is asked and nothing is sensed. The phone's alone, so
 * only the phone's settings render this (device build). It reads
 * `lib/car-link/choice-runtime`'s snapshot and dispatches; the calls are
 * the runtime's.
 */
import type { JSX } from "react"
import { useEffect, useSyncExternalStore } from "react"
import { Button, Notice, WaitingNotice } from "@some-ui/shared"

import {
  cancelCarPick,
  carChoice,
  carWaiting,
  chooseCar,
  pickCar,
  readCarChoice,
  subscribeCarChoice,
  watchCarChoice,
} from "@/lib/car-link/choice-runtime"
import { CAR_LINK_WORDS as W } from "@/lib/car-link/words"
import { SettingsBlock } from "@/components/settings/settings-page"

export const CarBluetooth = (): JSX.Element => {
  const choice = useSyncExternalStore(subscribeCarChoice, carChoice)
  useEffect(readCarChoice, [])
  useEffect(watchCarChoice, [])
  const chosen = choice.at === "reading" ? null : choice.chosen
  const busy = choice.at !== "shown"
  return (
    <SettingsBlock title={W.title}>
      <p className="text-muted-foreground text-sm">{W.about}</p>
      <p className="text-sm">
        {choice.at === "reading"
          ? null
          : chosen === null
            ? W.noneChosen
            : W.chosen(chosen.name)}
      </p>
      {choice.at === "picking" ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">{W.pickTitle}</p>
          <p className="text-muted-foreground text-sm">
            {choice.devices.length === 0 ? W.noPaired : W.pickAbout}
          </p>
          <ul className="space-y-2">
            {choice.devices.map((device) => (
              <li key={device.id}>
                <Button
                  variant={device.id === chosen?.id ? "default" : "outline"}
                  className="h-11 w-full justify-start"
                  onClick={() => chooseCar(device)}
                >
                  {device.name}
                </Button>
              </li>
            ))}
          </ul>
          <Button variant="ghost" className="h-11" onClick={cancelCarPick}>
            {W.cancel}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2" data-car-choice="">
          <Button className="h-11" disabled={busy} onClick={pickCar}>
            {chosen === null ? W.choose : W.change}
          </Button>
          {chosen === null ? null : (
            <Button
              variant="outline"
              className="h-11"
              disabled={busy}
              onClick={() => chooseCar(null)}
            >
              {W.stop}
            </Button>
          )}
        </div>
      )}
      <WaitingNotice waiting={carWaiting(choice)} letGoLabel={W.cancel} />
      {choice.at === "saving" ? (
        <Notice key="saving" role="status">
          {W.saving}
        </Notice>
      ) : null}
      {choice.at === "shown" && choice.problem !== null ? (
        <Notice key={choice.problem} role="alert" tone="warning" dismissible>
          {choice.problem}
        </Notice>
      ) : null}
    </SettingsBlock>
  )
}
