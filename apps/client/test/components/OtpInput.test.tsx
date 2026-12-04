import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { OtpInput } from '../../src/pages/ClientLogin'

const Wrapper = () => {
  const [value, setValue] = useState(' '.repeat(6))
  return (
    <>
      <OtpInput value={value} onChange={setValue} />
      <span data-testid="otp-value">{JSON.stringify(value)}</span>
    </>
  )
}

describe('OtpInput', () => {
  it('keeps later digits in place when a middle slot is cleared', () => {
    render(<Wrapper />)
    const inputs = screen.getAllByRole('textbox')

    ;['1', '2', '3', '4', '5', '6'].forEach((digit, i) => {
      fireEvent.change(inputs[i], { target: { value: digit } })
    })

    expect(inputs.map((input) => (input as HTMLInputElement).value).join('')).toBe('123456')

    fireEvent.change(inputs[2], { target: { value: '' } })

    const stored = JSON.parse(screen.getByTestId('otp-value').textContent || '""') as string
    expect(stored[2]).toBe(' ')
    expect(stored.replace(/\D/g, '')).toBe('12456')
    expect(inputs[2]).toHaveValue('')
    expect(inputs[3]).toHaveValue('4')
  })
})
