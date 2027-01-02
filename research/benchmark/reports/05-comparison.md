# 5. Comparison

Words, not scores, because no alternative was measured. Sources are in the [research report](04-framework-research.md). Electron entries marked **measured** come from our own runs.

| Criteria | Electron | Qt 6 | .NET / WPF | Wails 3 | Flutter |
|---|---|---|---|---|---|
| Maturity | High, 45 majors | Very high, since the 1990s | Very high on Windows; WinUI 3 is younger | Low: version 3 is ten weeks old | Medium on desktop |
| Windows stability | High; carries its own engine | High | Very high | Depends on WebView2, which changes every two weeks | Medium; desktop changed hands in May 2026 |
| Long-term support | Three newest majors, about 24 weeks each | Five years, paid; one year free | Three years per long-term .NET | No dated policy found | Newest stable |
| Predictable releases | Very: every 8 weeks | Twice a year | Every November, monthly patches | Uneven | Four dates a year, published ahead |
| Memory | Weak, **measured** | Likely best (not measured) | Likely good (not measured) | Engine shared with the system, still Chromium (not measured) | Likely middle (not measured) |
| Startup | Good enough, **measured** | Likely best (not measured) | Likely good (not measured) | Not measured | Not measured |
| Files | Node `fs`, already working and tested | Strong | Strong | Strong (Go), all rewritten | Good (Dart), all rewritten |
| Markdown editor | CodeMirror 6, already built | Rich-text box; ours to build | AvalonEdit; ours to build | CodeMirror 6 works | No match found |
| Packaging | Working for three systems | Good | Good, Windows only | Working, young | Good |
| Ecosystem | Very large | Large | Large on Windows | Small | Large, mostly phone |
| Cost to move | None | Complete rewrite | Complete rewrite, and loses Mac and Linux | The file side and the shell | Complete rewrite |
| Upkeep | Regular engine updates | C++ skills, licence duties | Low on Windows | Engine you do not control, two maintainers | Dart skills, own editor |

## Against the ten priorities in the brief

| Priority | Best fit | Does Electron meet it? |
|---|---|---|
| 1. Long-term stability | WPF, Qt, Electron | Yes, if updates are routine |
| 2. Predictable releases | Electron, .NET | Yes |
| 3. Ecosystem | Electron | Yes |
| 4. Reliable files | Any; today's code is already tested | Yes |
| 5. Local-first data | Any | Yes |
| 6. Windows compatibility | WPF, Electron | Yes |
| 7. Low memory | Qt | No, this is its weak point |
| 8. Fast startup | Qt | Yes, **measured** |
| 9. Small installer | Wails | No; some of it can be cut |
| 10. Maintainable 5 to 10 years | Electron, for a team this size | Yes |

Electron meets the first six. It loses on memory and size, which the brief puts seventh and ninth.
