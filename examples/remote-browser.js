const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');
const { Cluster } = require('puppeteer-cluster');

const browserWSEndpoint = process.env.CDP_URL;
if (!browserWSEndpoint) throw new Error('CDP_URL is required');

const remotePuppeteer = {
    async launch() {
        const browser = await puppeteer.connect({
            browserWSEndpoint,
            defaultViewport: null,
        });
        return {
            createBrowserContext: () => browser.createBrowserContext(),
            close: () => browser.disconnect(),
        };
    },
};

async function run() {
    const cluster = await Cluster.launch({
        puppeteer: remotePuppeteer,
        concurrency: Cluster.CONCURRENCY_CONTEXT,
        maxConcurrency: 2,
    });

    try {
        const values = await Promise.all(['first', 'second'].map(data =>
            cluster.execute(data, async ({ page, data: label }) => {
                const context = page.browserContext();
                const cookieName = 'cluster-example';
                const domain = 'fixture.invalid';

                assert.equal((await context.cookies()).some(cookie => cookie.name === cookieName), false);
                await context.setCookie({ name: cookieName, value: label, domain });
                await page.setContent('<h1>Remote browser fixture</h1>');

                const cookie = (await context.cookies()).find(item => item.name === cookieName);
                assert.equal(cookie?.value, label);
                const heading = await page.$eval('h1', element => element.textContent);
                assert.equal(heading, 'Remote browser fixture');
                return cookie.value;
            }),
        ));

        assert.deepEqual(values, ['first', 'second']);
        console.log(values.join(', '));
    } finally {
        await cluster.close();
    }
}

run().catch(error => {
    console.error(error.name);
    process.exitCode = 1;
});
