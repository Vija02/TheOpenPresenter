import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";

import { TimeZonePicker } from "../timeZone";

const meta: Meta<typeof TimeZonePicker> = {
  title: "Primitive/TimeZonePicker",
  component: TimeZonePicker,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => {
    const [value, setValue] = useState("Europe/London");
    return <TimeZonePicker value={value} onChange={setValue} />;
  },
};
