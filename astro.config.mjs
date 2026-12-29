import starlight from "@astrojs/starlight";
import tailwind from "@astrojs/tailwind";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://cloudticon.com",
  integrations: [
    starlight({
      title: "Cloudticon",
      favicon: "/favicon.ico",
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/cloudticon",
        },
      ],
      sidebar: [
        {
          label: "Getting Started",
          items: [
            { label: "Install", slug: "home/install" },
            { label: "Migrate from Helm", slug: "home/migrate-from-helm" },
            {
              label: "Downloads",
              link: "https://github.com/cloudticon/ct/releases",
              attrs: { target: "_blank" },
            },
          ],
        },
        {
          label: "CT CLI",
          items: [
            { label: "Overview", slug: "ct/cli-overview" },
            { label: "ct init", slug: "ct/cmd-init" },
            { label: "ct check", slug: "ct/cmd-check" },
            { label: "ct template", slug: "ct/cmd-template" },
            { label: "ct diff", slug: "ct/cmd-diff" },
            { label: "ct apply", slug: "ct/cmd-apply" },
            { label: "ct delete", slug: "ct/cmd-delete" },
            { label: "ct list", slug: "ct/cmd-list" },
            { label: "ct dev", slug: "ct/cmd-dev" },
            { label: "ct explain", slug: "ct/cmd-explain" },
            { label: "ct types", slug: "ct/cmd-types" },
            { label: "Values", slug: "ct/values" },
            {
              label: "Diagnostics and exit codes",
              slug: "ct/diagnostics",
            },
          ],
        },
        {
          label: "GitOps & packages",
          items: [
            { label: "Pin and vendor packages", slug: "ct/lock-and-vendor" },
            { label: "Render Release files", slug: "ct/render-and-releases" },
            {
              label: "Build images and use CtRelease",
              slug: "ct/ctrelease-controller",
            },
          ],
        },
        {
          label: "CT Dev",
          items: [
            { label: "Overview", slug: "ct-dev/overview" },
            { label: "dev()", slug: "ct-dev/dev-function" },
            { label: "config()", slug: "ct-dev/config-function" },
            { label: "env() & prompt()", slug: "ct-dev/helpers" },
          ],
        },
        {
          label: "Patterns",
          items: [
            { label: "Factories", slug: "patterns/high-level-factories" },
            { label: "Custom factories", slug: "patterns/factory-helpers" },
            { label: "Base Primitive", slug: "patterns/base-primitive" },
            { label: "Shared Factories", slug: "patterns/shared-factories" },
            { label: "Examples", slug: "patterns/examples" },
          ],
        },
        {
          label: "Visual Studio Code",
          items: [{ label: "Overview", slug: "ct-vscode/overview" }],
        },
        {
          label: "Comparisons",
          items: [
            { label: "CT vs Helm", slug: "comparisons/ct-vs-helm" },
            { label: "CT vs Kustomize", slug: "comparisons/ct-vs-kustomize" },
            { label: "CT vs Terraform", slug: "comparisons/ct-vs-terraform" },
            { label: "CT vs Pulumi", slug: "comparisons/ct-vs-pulumi" },
          ],
        },
        {
          label: "Manifesto",
          items: [
            {
              label: "K8s TypeScript Ecosystem",
              slug: "manifesto/k8s-typescript-ecosystem",
            },
          ],
        },
      ],
      head: [
        // Rendered from scripts/og-image.html at 1200x630.
        {
          tag: "meta",
          attrs: { property: "og:image", content: "https://cloudticon.com/og.png" },
        },
        {
          tag: "meta",
          attrs: { property: "og:image:width", content: "1200" },
        },
        {
          tag: "meta",
          attrs: { property: "og:image:height", content: "630" },
        },
        {
          tag: "meta",
          attrs: {
            property: "og:image:alt",
            content: "Cloudticon ct: Replace Helm templates with TypeScript",
          },
        },
        {
          tag: "link",
          attrs: {
            rel: "icon",
            type: "image/png",
            sizes: "32x32",
            href: "/favicon-32x32.png",
          },
        },
        {
          tag: "link",
          attrs: {
            rel: "icon",
            type: "image/png",
            sizes: "16x16",
            href: "/favicon-16x16.png",
          },
        },
        {
          tag: "link",
          attrs: {
            rel: "apple-touch-icon",
            sizes: "180x180",
            href: "/apple-touch-icon.png",
          },
        },
        {
          tag: "script",
          content: `if(!localStorage.getItem('starlight-theme')){localStorage.setItem('starlight-theme','dark');document.documentElement.dataset.theme='dark';}`,
        },
        {
          tag: "script",
          attrs: {
            async: true,
            src: "https://www.googletagmanager.com/gtag/js?id=G-3KNX7M7RGK",
          },
        },
        {
          tag: "script",
          content: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-3KNX7M7RGK');`,
        },
      ],
      customCss: ["./src/styles/custom.css"],
      expressiveCode: {
        themes: ["github-dark-dimmed", "github-light"],
        styleOverrides: {
          borderRadius: "0.5rem",
          codePaddingBlock: "0.75rem",
          codePaddingInline: "1rem",
        },
      },
    }),
    tailwind({ applyBaseStyles: false }),
  ],
});
