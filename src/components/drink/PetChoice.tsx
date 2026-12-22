import { PET_NAMES } from "../../lib/pet";
import type { Settings } from "../../lib/types";
import { Segmented } from "../ui/Controls";

/** Who lives in the bottle, if anyone. */
export function PetChoice({ pet, onChange }: { pet: Settings["pet"]; onChange: (p: Settings["pet"]) => void }) {
  return (
    <Segmented
      size="sm"
      label="Bottle pet"
      value={pet}
      options={[
        { value: "none", label: "None" },
        { value: "fish", label: PET_NAMES.fish },
        { value: "axolotl", label: PET_NAMES.axolotl },
      ]}
      onChange={onChange}
    />
  );
}
