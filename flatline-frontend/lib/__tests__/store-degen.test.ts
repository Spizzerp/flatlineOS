import { describe, it, expect, beforeEach } from 'vitest'
import { useStore } from '../store'

describe('Degen Mode Store', () => {
  beforeEach(() => {
    // Reset store to initial state
    useStore.setState({
      degenMode: false,
      degenSlots: [
        { asset: 'SOL', side: 'long' },
        { asset: 'ETH', side: 'long' },
        { asset: 'BTC', side: 'long' },
      ],
      degenPositions: [null, null, null],
      degenPnL: {},
      assetPriceHistories: {},
      position: null,
      assets: [
        { id: 0, feedId: '0xabc', symbol: 'SOL', name: 'Solana', category: 'Crypto', isEnabled: true, maxExposureBps: 1000, tradingFeeBpsOverride: 0, maxLeverage: 1000, maxConfidenceBps: 100, marketHours: { hasMarketHours: false, openHour: 0, closeHour: 0, tradingDays: 0 }, spreadBpsOverride: 0 },
        { id: 1, feedId: '0xdef', symbol: 'ETH', name: 'Ethereum', category: 'Crypto', isEnabled: true, maxExposureBps: 1000, tradingFeeBpsOverride: 0, maxLeverage: 1000, maxConfidenceBps: 100, marketHours: { hasMarketHours: false, openHour: 0, closeHour: 0, tradingDays: 0 }, spreadBpsOverride: 0 },
        { id: 2, feedId: '0x123', symbol: 'BTC', name: 'Bitcoin', category: 'Crypto', isEnabled: true, maxExposureBps: 1000, tradingFeeBpsOverride: 0, maxLeverage: 1000, maxConfidenceBps: 100, marketHours: { hasMarketHours: false, openHour: 0, closeHour: 0, tradingDays: 0 }, spreadBpsOverride: 0 },
        { id: 3, feedId: '0x456', symbol: 'XAU', name: 'Gold', category: 'Commodity', isEnabled: true, maxExposureBps: 1000, tradingFeeBpsOverride: 0, maxLeverage: 1000, maxConfidenceBps: 100, marketHours: { hasMarketHours: false, openHour: 0, closeHour: 0, tradingDays: 0 }, spreadBpsOverride: 0 },
      ] as any,
    })
  })

  it('toggleDegenMode enables degen mode', () => {
    const { toggleDegenMode } = useStore.getState()
    toggleDegenMode()
    expect(useStore.getState().degenMode).toBe(true)
  })

  it('toggleDegenMode disables degen mode and clears state', () => {
    useStore.setState({ degenMode: true, degenPnL: { '0': { pnl: 1, pnlPercent: 50 } } })
    const { toggleDegenMode } = useStore.getState()
    toggleDegenMode()
    const state = useStore.getState()
    expect(state.degenMode).toBe(false)
    expect(state.degenPnL).toEqual({})
    expect(state.assetPriceHistories).toEqual({})
  })

  it('blocks toggle when normal position is open', () => {
    useStore.setState({
      position: {
        asset: 'SOL', side: 'long', entryPrice: 100,
        size: 5 as any, leverage: 100 as any,
        liquidationPrice: 99, openTime: Date.now(),
      },
    })
    const { toggleDegenMode } = useStore.getState()
    toggleDegenMode()
    expect(useStore.getState().degenMode).toBe(false) // Should not toggle
  })

  it('blocks toggle when degen positions are open', () => {
    useStore.setState({
      degenMode: true,
      degenPositions: [
        { asset: 'SOL', side: 'long', entryPrice: 100, size: 5, leverage: 100, liquidationPrice: 99, openTime: Date.now() } as any,
        null,
        null,
      ],
    })
    const { toggleDegenMode } = useStore.getState()
    toggleDegenMode()
    expect(useStore.getState().degenMode).toBe(true) // Should not toggle off
  })

  it('setDegenSlotAsset changes asset for a slot', () => {
    useStore.setState({ degenMode: true })
    const { setDegenSlotAsset } = useStore.getState()
    setDegenSlotAsset(1, 'XAU')
    expect(useStore.getState().degenSlots[1].asset).toBe('XAU')
    // Others unchanged
    expect(useStore.getState().degenSlots[0].asset).toBe('SOL')
    expect(useStore.getState().degenSlots[2].asset).toBe('BTC')
  })

  it('setDegenSlotSide changes side for a slot', () => {
    useStore.setState({ degenMode: true })
    const { setDegenSlotSide } = useStore.getState()
    setDegenSlotSide(0, 'short')
    expect(useStore.getState().degenSlots[0].side).toBe('short')
    expect(useStore.getState().degenSlots[1].side).toBe('long') // unchanged
  })

  it('blocks slot changes when degen positions are open', () => {
    useStore.setState({
      degenMode: true,
      degenPositions: [
        { asset: 'SOL', side: 'long', entryPrice: 100, size: 5, leverage: 100, liquidationPrice: 99, openTime: Date.now() } as any,
        null,
        null,
      ],
    })
    const { setDegenSlotAsset, setDegenSlotSide } = useStore.getState()
    setDegenSlotAsset(0, 'XAU')
    setDegenSlotSide(0, 'short')
    // Should remain unchanged because positions are open
    expect(useStore.getState().degenSlots[0].asset).toBe('SOL')
    expect(useStore.getState().degenSlots[0].side).toBe('long')
  })

  it('updateAssetPrice tracks price history for degen slot assets', () => {
    useStore.setState({
      degenMode: true,
      selectedAsset: 'SOL',
      assetPrices: {},
    })
    const { updateAssetPrice } = useStore.getState()
    updateAssetPrice('SOL', 100)
    updateAssetPrice('ETH', 3000)
    updateAssetPrice('XAU', 2000) // Not a slot asset

    const state = useStore.getState()
    expect(state.assetPriceHistories['SOL']?.length).toBe(1)
    expect(state.assetPriceHistories['ETH']?.length).toBe(1)
    // XAU is not in the default degen slots, so no history
    expect(state.assetPriceHistories['XAU']).toBeUndefined()
  })

  it('updateAssetPrice computes degenPnL for positions', () => {
    useStore.setState({
      degenMode: true,
      selectedAsset: 'SOL',
      degenPositions: [
        { asset: 'SOL', side: 'long', entryPrice: 100, size: 5, leverage: 100, liquidationPrice: 99, openTime: Date.now() } as any,
        null,
        null,
      ],
      assetPrices: {},
      poolStats: null,
    })
    const { updateAssetPrice } = useStore.getState()
    updateAssetPrice('SOL', 101)

    const state = useStore.getState()
    // Slot 0 has a position on SOL
    expect(state.degenPnL['0']).toBeDefined()
    expect(state.degenPnL['0'].pnlPercent).toBeGreaterThan(0) // price up → long profit
  })

  it('setDegenPositions updates positions', () => {
    const mockPos = {
      asset: 'ETH', side: 'long' as const, entryPrice: 3000,
      size: 5 as any, leverage: 100 as any,
      liquidationPrice: 2970, openTime: Date.now(),
    }
    const { setDegenPositions } = useStore.getState()
    setDegenPositions([null, mockPos as any, null])
    expect(useStore.getState().degenPositions[1]).toEqual(mockPos)
    expect(useStore.getState().degenPositions[0]).toBeNull()
  })
})
