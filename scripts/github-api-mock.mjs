export function createGitHubApiMock(expectedToken = "test-token-qingjian-e2e") {
  let content = "";
  let fileSha = "";
  let sequence = 0;

  const install = async (router) => {
    await router.route("https://api.github.com/**", async (route) => {
      const request = route.request();
      const authorization = request.headers().authorization;
      if (authorization !== `Bearer ${expectedToken}`) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ message: "Bad credentials" })
        });
        return;
      }

      const url = new URL(request.url());
      if (
        !url.pathname.startsWith(
          "/repos/qingjian-e2e/private-memos/contents/"
        )
      ) {
        await route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({ message: "Not Found" })
        });
        return;
      }

      if (request.method() === "GET") {
        if (!content) {
          await route.fulfill({
            status: 404,
            contentType: "application/json",
            body: JSON.stringify({ message: "Not Found" })
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            type: "file",
            encoding: "base64",
            content,
            sha: fileSha
          })
        });
        return;
      }

      if (request.method() === "PUT") {
        const body = request.postDataJSON();
        if (fileSha && body.sha !== fileSha) {
          await route.fulfill({
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({ message: "Conflict" })
          });
          return;
        }
        if (!fileSha && body.sha) {
          await route.fulfill({
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({ message: "Conflict" })
          });
          return;
        }

        sequence += 1;
        content = body.content;
        fileSha = `file-sha-${sequence}`;
        await route.fulfill({
          status: sequence === 1 ? 201 : 200,
          contentType: "application/json",
          body: JSON.stringify({
            content: { sha: fileSha },
            commit: { sha: `commit-sha-${sequence}` }
          })
        });
        return;
      }

      await route.fulfill({
        status: 405,
        contentType: "application/json",
        body: JSON.stringify({ message: "Method Not Allowed" })
      });
    });
  };

  return {
    install,
    snapshot: () => ({ content, fileSha, sequence })
  };
}
