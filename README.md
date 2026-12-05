# Pravda plugin: Marxists Internet Archive

## Install
1. Create a public GitHub repository and push these files (including `.github`) to the `main` branch.
2. Wait for the "Publish plugins" action to finish.
3. In Pravda: More > Settings > Repositories, add
   `https://raw.githubusercontent.com/USER/REPO/dist/plugins.min.json`
4. In Browse > Available, install Marxists Internet Archive.

## Use
- Filter > Section: Selected Marxists, Library, History, Subjects, Encyclopedia, Browse.
- Filter > Browse by: Author, Section, Periodical (the home page's dropdowns).
- Search (source or global): writers, periodicals and sitemap pages, plus a Google full-text entry.
- A work listed inside a writer's page: paste its address into global search to open it with its own chapters.

## Update
Edit `mia.js`, raise `VERSION`, push, then update the plugin in the app.
`sitemap.json` holds the pages from the supplied sitemap (admin and cross-language pages removed).
