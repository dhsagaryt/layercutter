# Hosting Layer Cutter Studio

The deployable site for Studio 4.0 is **docs/**. It already includes the web app, model, runtime and licences. All URLs are relative, so the same files work at the domain root or a path such as /layer-cutter/. No build step is needed to publish the supplied copy.

## Option 1 · GitHub Pages

1. Extract the ZIP. Create your repository. If it will be public, keep private assets and client projects outside it.
2. On the repository’s Code tab choose **Add file → Upload files**. Drag the **docs folder itself** into the page so the repository contains **docs/index.html**, **docs/assets/** and **docs/ai/**. Include the icons, manifest, sw.js and licence files. Keep .nojekyll if your upload method supports hidden files. Commit to main.
3. Open **Settings → Pages → Build and deployment**. Select **Deploy from a branch**, choose **main** and **/docs**, then **Save**.
4. After deployment, open the URL shown in Pages. It normally looks like https://YOUR-ACCOUNT.github.io/YOUR-REPOSITORY/. Keep the trailing slash.
5. Run the launch checks below. For future changes, commit the updated docs folder to the same branch. If you use Git locally, commit the actual model and Wasm files. A Git LFS pointer is insufficient for this static deployment.

If you uploaded the **contents** of docs at the repository root, choose **/(root)** instead. A ZIP by itself cannot serve as the site. Keep private material out of the entire public repository even if only /docs is published.

GitHub Pages is suitable for a personal or project site within its usage terms. For a paid SaaS product, commercial checkout or operation of an online business, use hosting that permits that use. See [GitHub’s publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) and [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

## Option 2 · Hostinger, cPanel, Apache or Nginx

1. In your hosting file manager create a folder such as **public_html/layer-cutter/**. Upload everything **inside docs/** into it. The entry file should be **public_html/layer-cutter/index.html**. Preserve names and letter case.
2. Enable HTTPS and access the folder through its public HTTPS URL. Use a dedicated origin or subdomain if unrelated apps share your domain. Site storage and service workers are origin-based.
3. Check the MIME types below. Avoid redirects to a sign-in page or a fallback that returns HTML for every missing file.
4. Keep the application files and the ai directory together. If a security header is configured at your host, permit same-origin scripts, styles, blobs for local image previews and WebAssembly compilation. The HTML already includes a content security policy.
5. When updating, upload assets and model files first, then index.html, then sw.js. Serve sw.js and index.html with revalidation. Close old tabs and reopen the app to activate a waiting worker. Save active projects before clearing any site data.

| Extension | Content type |
|---|---|
| .js and .mjs | text/javascript or application/javascript |
| .wasm | application/wasm |
| .onnx | application/octet-stream |
| .webmanifest | application/manifest+json |
| .svg | image/svg+xml |

Example for Apache hosts that permit AddType directives. Add only the lines needed in the application directory’s .htaccess file.

~~~apache
AddType application/wasm .wasm
AddType application/octet-stream .onnx
AddType text/javascript .mjs
AddType application/manifest+json .webmanifest
~~~

For Nginx, the following is an example inside a server block with a matching document root. It assumes the files are in the layer-cutter subfolder under that root. Keep the server’s regular MIME types enabled.

~~~nginx
location /layer-cutter/ {
    index index.html;
    try_files $uri $uri/ =404;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;
    location ~* \.mjs$ { default_type text/javascript; }
    location ~* \.wasm$ { default_type application/wasm; }
    location ~* \.onnx$ { default_type application/octet-stream; }
    location ~* \.webmanifest$ { default_type application/manifest+json; }
}
~~~

## Local use and customisation

- **No installation** — Open portable/Layer-Cutter.html. It includes the model and runs without internet. If a file preview displays code, save the file and open it directly in a browser. Opening docs/index.html as a local file skips hosted AI loading.
- **Test your site locally** — With Python 3.9+ installed, double-click Preview-Windows.cmd or run `python tools/serve.py`. This binds to the loopback address and serves only docs. Press Ctrl+C to stop it. Use a real static web server for visitors.
- **Branding** — In docs/assets/config.js change name and printPpi. Available resolutions are 72, 96, 150, 300 and 600. For a full rebrand update the page title, manifest, icon.svg and both PNG icons. Edit theme colours in docs/assets/studio.css.
- **After source changes** — Run `python tools/build.py` to rebuild the portable file and the versioned service worker. On Windows, `py -3 tools/build.py` works with the Python launcher. It reads docs/index.html, gathers its linked resources and embeds the bundled model when enabled. Edit the files in docs first.
- **Optional smaller deployment** — Set ai to false, rebuild and omit docs/ai if you do not need the model. Keep third-party notices for anything you distribute. The supplied full build is ready to use. The optional `python tools/install_ai.py` re-downloads the pinned runtime and model with integrity checks and regenerates both builds. It requires internet and is unnecessary for the first deployment.
- **Local storage** — Users choose whether to enable one recovery slot per site path. The service worker caches application files and the four AI assets when used. It skips images and project downloads. The older Qt WebEngine 5 embedded browser skips service-worker registration because of an observed native crash. Use current Chrome or Edge for the full experience.

## Launch checks

1. Load the page in a fresh browser tab. Five practice layers should appear. Choose Select subject · AI on the lotus. The first hosted use loads about 15 MB of runtime and model data from your own site.
2. If AI fails, check the network responses for **ai/ort.wasm.min.js**, **ai/ort-wasm-simd-threaded.mjs**, **ai/ort-wasm-simd-threaded.wasm** and **ai/u2netp.onnx**. They should return the original files with HTTP 200. The ONNX model is exactly 4,574,861 bytes. Use a current browser with WebAssembly SIMD support.
3. Use Artboard, add a shape or text, download the project and reopen it. Check Export → PSD and Layout PNG.
4. After the worker has installed, reload once online, run AI, then try an offline reload. Browser cache eviction, privacy modes or low disk space may remove cached files. Keep the portable file for fully disconnected work.
5. If you update a site and still see an old copy, close every tab on that app before reopening. To remove an existing offline installation, unregister its worker through browser site tools. Clearing all site data also removes recovery copies.

The application has no built-in accounts, server-side storage, ads, analytics, payment processing or upload endpoint. Your hosting provider can still log ordinary requests for web assets. Serve trusted code and avoid adding third-party scripts to a design workspace.


## Updating a version 3 site

1. Download a .layercut copy of any unsaved designs in your current browser. Keep a backup of the existing site outside the public folder.
2. Replace the entire deployed docs tree. Version 4 references three new script modules and a new stylesheet. Upload all of them, including ai and the updated index and worker. Upload sw.js last.
3. Close every older editor tab for the same URL. Reopen the page, reload once if necessary and check the **Studio 4** label. If an older worker persists, first download any recovery draft. Then remove only that app’s service worker in browser developer tools and reload online.
4. Open examples/Ivory-Label.layercut from the kit, export a Layout SVG and try the AI on a sample. Run AI once online before testing a cached offline reload. A new cache release can require a fresh model download.
5. If a deployment fails, restore the previous complete tree and matching service worker. Retain version 4 projects and open them using the version 4 portable copy.

For the first public test, use a non-confidential sample. Verify the final URL and check the browser network panel for missing files. A local nested-path test cannot verify your server’s redirects, MIME mappings or caching policy.
