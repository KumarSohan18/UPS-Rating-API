import express from 'express';
import { getConfig } from './config';
import routes from './routes/routes';

const app = express();
app.use(express.json());
app.use(routes);

const config = getConfig();
const port = config.PORT;

app.listen(port, () => {
  console.log(`Carrier integration service listening on http://localhost:${port}`);
});

export default app;
