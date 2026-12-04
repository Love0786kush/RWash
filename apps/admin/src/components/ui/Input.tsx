import type {
  ChangeEvent,
  ComponentProps,
  FC,
  InputHTMLAttributes,
} from "react";
import { Input as BoardInput } from "@/components/base/input/input";
import { cx } from "@/utils/cx";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input: FC<InputProps> = ({
  label,
  error,
  className,
  required,
  disabled,
  readOnly,
  onChange,
  ...props
}) => (
  <BoardInput
    // Native input attributes are forwarded to the BoardUI field; the
    // incompatible handlers/value types are normalised below.
    {...(props as unknown as ComponentProps<typeof BoardInput>)}
    label={label}
    isRequired={required}
    isDisabled={disabled}
    isReadOnly={readOnly}
    isInvalid={Boolean(error)}
    errorMessage={error}
    onChange={
      onChange
        ? (value) =>
            onChange({ target: { value } } as ChangeEvent<HTMLInputElement>)
        : undefined
    }
    className={cx("mb-3", className)}
  />
);
