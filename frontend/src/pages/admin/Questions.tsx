import { useTranslation } from "react-i18next";
import Messenger from "../../components/Messenger";

export default function AdminMessages() {
  const { t } = useTranslation();
  return (
    <div>
      <Messenger emptyContactsLabel={t("adminMessages.emptyContacts")} />
    </div>
  );
}
