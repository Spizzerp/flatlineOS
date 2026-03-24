# Contributing to Flatline

Thanks for your interest in contributing! Here's how to get started.

## Development Setup

### Prerequisites

- Rust (latest stable) + Solana CLI 1.18.x
- Anchor 0.29.0
- Node.js 20+
- A Helius API key (free tier: [helius.dev](https://helius.dev))

### Local Environment

```bash
git clone https://github.com/spizzerp/flatlineOS.git
cd flatline

# Install all dependencies
npm install
cd flatline-frontend && npm install && cd ..
cd services/backend && npm install && cd ../..

# Copy environment templates
cp services/backend/.env.example services/backend/.env
cp flatline-frontend/.env.example flatline-frontend/.env.local

# Build the Solana program
anchor build
```

### Running Tests

```bash
# Anchor integration tests (32 tests, local validator)
COPYFILE_DISABLE=1 anchor test --provider.cluster localnet

# Frontend unit tests
cd flatline-frontend && npm test
```

### Running Locally

```bash
# Backend (port 3002)
cd services/backend && npm run dev

# Frontend (port 3000) — separate terminal
cd flatline-frontend && npm run dev
```

## Submitting Changes

### Pull Request Process

1. **Fork** the repository and create a branch from `main`
2. **Name your branch** descriptively: `fix/liquidation-rounding`, `feat/new-asset-type`, etc.
3. **Make your changes** — keep commits focused and atomic
4. **Run tests** and make sure they pass before pushing
5. **Open a PR** against `main` with a clear description of what and why

### PR Guidelines

- Keep PRs focused — one feature or fix per PR
- Include context in the description: what problem does this solve?
- If touching the smart contract, describe the on-chain impact
- Add tests for new functionality
- Update `.env.example` files if you add new environment variables

### Commit Messages

Write clear commit messages that explain what changed and why:

```
Fix liquidation price calculation for short positions

The previous calculation didn't account for funding rate accrual,
causing premature liquidations on short positions held overnight.
```

## Code Style

- **Rust** (smart contract): Follow standard Rust conventions. `cargo fmt` and `cargo clippy` should pass.
- **TypeScript** (backend/frontend): Use the existing patterns in the codebase. Prefer explicit types over `any`.
- **Tests**: Anchor tests in `tests/`, frontend tests with Vitest in `flatline-frontend/lib/__tests__/`.

## Architecture Notes

Before diving into the code:

- `CLAUDE.md` has comprehensive documentation of the architecture, account structs, instructions, and deployment details
- `REVENUE.md` covers the revenue protection system (spread, dynamic fees, funding rates)
- `MOBILE.md` covers mobile/PWA/TWA support

## Security

If your change touches the smart contract or backend transaction building:

- Consider oracle manipulation vectors
- Check for integer overflow/underflow (use `checked_*` math)
- Verify PDA derivation correctness
- Think about what happens with stale prices
- Review the audit fix notes in `CLAUDE.md` for context on past vulnerabilities

If you find a security issue, see [SECURITY.md](SECURITY.md) — do not open a public issue.

## Questions?

Open a discussion or issue. We're happy to help you get oriented in the codebase.
