# DevPalette

DevPalette is a pack of Visual Studio Code color themes inspired by the
developer tools you use every day. Install the extension once, and every theme
is available in the VS Code theme picker.

## Themes

<!-- themes:start -->
| Theme | Type | Inspired by |
| --- | --- | --- |
| Blurple Night | Dark | Stripe |
| Bun Bakery | Light | Bun |
| Courier Orange | Dark | Postman |
| Edge Orange Light | Light | Cloudflare |
| Ember Store | Dark | Firebase |
| Emerald Base | Dark | Supabase |
| Five Swatch | Dark | Figma |
| Geist Paper | Light | Vercel |
| Glitch Purple | Dark | Sentry |
| Harbor Blue | Dark | Docker |
| Leaf Atlas | Dark | MongoDB |
| Market Green Light | Light | Shopify |
| Monochrome Mail | Dark | Resend |
| Quiet Page | Light | Notion |
| Shield Ember | Dark | Auth0 |
| Signal Red | Dark | Twilio |
| Teal Deploy | Dark | Netlify |
| Xenon Search Light | Light | Algolia |
<!-- themes:end -->

## Install

1. In VS Code, open the **Extensions** view.
1. Search for `DevPalette`.
1. Click **Install**.

## Choose a theme

1. Open the theme picker: press `Ctrl+K Ctrl+T` (`Cmd+K Cmd+T` on macOS).
1. Use the arrow keys to preview a theme.
1. Press `Enter` to apply it.

You can also open the theme picker from the Command Palette with the
**Preferences: Color Theme** command.

## Add a theme

Each theme starts as a small palette file in the `palettes` folder. A build
script turns every palette into a complete VS Code theme.

1. Copy an existing file in `palettes`, such as `blurple-night.json`, and give
   it a new name.
1. Change `name`, `type` (`dark` or `light`), `inspiredBy`, and the colors.
1. Run the build:

   ```sh
   npm run build
   ```

   The build checks every palette before it writes anything. It stops with an
   error if text is hard to read, for example when a code color doesn't have
   a 4.5:1 contrast ratio with the editor background. It also warns you when
   two themes look too much alike.

1. Press `F5` to open a VS Code window with the extension loaded, and then
   preview your theme.

To check the palettes without writing any files, run `npm run check`.

### Palette format

| Field | Description |
| --- | --- |
| `name` | The theme name shown in the theme picker. |
| `type` | `dark` or `light`. |
| `inspiredBy` | The tool that inspired the theme. Shown in this README only. |
| `ui` | Colors for the editor interface, such as the background, side bar, accent, and status bar. |
| `syntax` | Colors for code: keywords, strings, functions, types, numbers, comments, properties, punctuation, and variables. |
| `monochrome` | Optional. When `true`, keywords are bold and types are italic, so a grayscale theme stays readable. |
| `terminal` | Optional. Overrides the 16 terminal colors. |

## Development

| Command | Description |
| --- | --- |
| `npm run build` | Check the palettes and generate the themes, `package.json` theme list, and the table in this README. |
| `npm run check` | Check the palettes only. |
| `npm run lint` | Lint the build script. |
| `npm run package` | Build the themes and create a `.vsix` package. |

## Disclaimer

DevPalette themes are inspired by the color schemes of the tools named in the
themes table. DevPalette isn't affiliated with, endorsed by, or sponsored by any
of these companies. All product names and trademarks belong to their owners.

## License

[MIT](LICENSE)
