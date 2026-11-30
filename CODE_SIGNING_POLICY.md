# Code signing policy

EF Komanda is free and open source (MIT license). Release installers are built by GitHub Actions from the source in this repository.

- Signing certificates are provided by the SignPath Foundation once the project is approved. Until then, installers are unsigned and Windows SmartScreen may show a warning.
- Only the maintainer, Eyal Filkovsky, approves releases for signing, with multi-factor sign in.
- Only builds made from this repository's tagged releases are signed.
- EF Komanda keeps all data on your PC. It has no server and sends no personal data. The only network use is a quiet check for new versions on GitHub, and optional address suggestions.

Questions: https://www.eyalf.com/#contact
