import { beforeEach, describe, expect, it } from 'vitest'
import userEvent from '@testing-library/user-event'
import { render, screen } from '@/shared/lib/test-utils'
import { useCreatorStore } from '@/entities/creator'
import { OgImageCheckbox } from '../OgImageCheckbox'

describe('OgImageCheckbox', () => {
  beforeEach(() => {
    useCreatorStore.setState({ preferences: {} })
  })

  it('is off until the sender turns it on', async () => {
    render(<OgImageCheckbox />)
    const toggle = screen.getByRole('switch', { name: 'Social Media Preview' })
    expect(toggle).not.toBeChecked()

    await userEvent.setup().click(toggle)

    expect(toggle).toBeChecked()
    expect(useCreatorStore.getState().preferences.includeOgImage).toBe(true)
  })
})
