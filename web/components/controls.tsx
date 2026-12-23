import { Checkbox } from "@moritzbrantner/ui/components/stable/checkbox";
import { Label } from "@moritzbrantner/ui/components/stable/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@moritzbrantner/ui/components/stable/native-select";
import { useId } from "react";

import { type LabScenario, findLabScenario, labScenarios } from "../lab/scenarios";
import { type Engine, engineOf, engines } from "../lib/engines";

export type Options = { animate: boolean; bounds: boolean };

export function Controls(props: {
  scenario: LabScenario;
  engine: Engine;
  options: Options;
  disabled: boolean;
  show(change: { engine?: Engine; scenario?: LabScenario }): void;
  change(options: Options): void;
}) {
  const { scenario, engine, options, disabled, show, change } = props;
  const id = useId();
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-scene`}>Scene</Label>
        <NativeSelect
          id={`${id}-scene`}
          value={scenario.id}
          disabled={disabled}
          onChange={(event) => show({ scenario: findLabScenario(event.target.value)! })}
        >
          {labScenarios.map(({ id: value, title }) => (
            <NativeSelectOption key={value} value={value}>
              {title}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-engine`}>Engine</Label>
        <NativeSelect
          id={`${id}-engine`}
          aria-describedby={`${id}-description`}
          value={engine.id}
          disabled={disabled}
          onChange={(event) => show({ engine: engineOf(event.target.value)! })}
        >
          {engines.map(({ id: value, renderer }) => (
            <NativeSelectOption key={value} value={value}>
              {renderer.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <p id={`${id}-description`} className="text-sm text-muted-foreground">
          {engine.description}
        </p>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={options.animate}
            disabled={disabled}
            onCheckedChange={(checked) => change({ ...options, animate: checked === true })}
          />
          Animate
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={options.bounds && engine.drawsBounds}
            disabled={disabled || !engine.drawsBounds}
            onCheckedChange={(checked) => change({ ...options, bounds: checked === true })}
          />
          Show bounds
        </label>
      </div>
    </div>
  );
}
